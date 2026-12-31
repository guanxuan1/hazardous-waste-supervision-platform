package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** A station's physical handover and a truck's receiving record have independent measurements. */
final class WaterMetering {
    private WaterMetering() {}
    private static final String DRIVER="驾驶员", CENTER="处置员", KEY="dossiers";
    static final String NET_SOURCE="驾驶员申报本站净重";
    private static final Set<String> TASKS=Set.of("checkSite","preWeigh","startPumping","meterReading",
            "reviewMetering","factoryArrival","matchTransfer","startProcessing","saveAndIssueReceipt");

    static boolean command(Change c, Map<String,Object> r) {
        if (!KEY.equals(c.key) || !TASKS.contains(c.action)) return false;
        require(r!=null && "pickup".equals(r.get("kind")), "请选择收水联单",409);
        switch (c.action) {
            case "factoryArrival","matchTransfer" -> transfer(c,r);
            case "startProcessing" -> startProcessing(c,r);
            case "saveAndIssueReceipt" -> {
                require("处置凭证".equals(c.fields.get("purpose")), "保存并出具回执需要处理凭证");
                saveResult(c,r);
                WaterTrips.issueReceipt(c,r);
            }
            case "reviewMetering" -> StationReadings.review(c,r);
            default -> {
                requireDriver(c,r);
                require(active(r) && "待转移".equals(r.get("status")) && !Boolean.TRUE.equals(r.get("waitingForStop"))
                        && !r.containsKey("routeNotice") && "已到达".equals(r.get("pickupStage")) && r.containsKey("arrivedAt"),
                        "请在当前有效站点确认到达，开始接水后不可更换站点",409);
                if ("meterReading".equals(c.action)) {
                    require(r.containsKey("pumpingAt"), "开始接水后登记本站辅助读数",409);
                    StationReadings.record(c,r);
                } else {
                    require(!r.containsKey("pumpingAt"),"本站已开始接水，不能重复开始或重置称重",409);
                    if ("checkSite".equals(c.action)) check(c,r);
                    else if ("preWeigh".equals(c.action)) weigh(c,r);
                    else start(c,r);
                }
            }
        }
        return true;
    }

    static boolean active(Map<String,Object> r) {
        return "1".equals(text(r.get("meteringVersion")));
    }

    static boolean net(Map<String,Object> values) {
        return "net".equals(values.get("measurementMode"));
    }

    // An explicit net declaration is not a scale ticket. Do not accept overrides of the
    // manifest, operator, date, evidence or the result of an earlier scale check.
    private static void requireNet(Change c,Map<String,Object> r) {
        requireDriver(c,r);
        var allowed=switch (c.action) {
            case "checkSite" -> Set.of("measurementMode","station","actualType","note");
            case "startPumping" -> Set.of("measurementMode","note");
            default -> Set.of("measurementMode","actual","note");
        };
        require(allowed.containsAll(c.fields.keySet()),"本站净重按联单登记，请勿附带其他计量或联单字段");
        require(!Boolean.TRUE.equals(r.get("waitingForStop")) && !r.containsKey("routeNotice"),
                "请先核对最新站序",409);
        // A scale can expire after a valid start. Its old ticket is retained for
        // audit and not used to compute a subsequently declared net amount.
        boolean afterStart="verifyPickup".equals(c.action) && r.containsKey("pumpingAt");
        if (!"checkSite".equals(c.action))
            require(!invalidPreWeigh(r,!afterStart),"本站前称无效，请先重新核验站点与类别",409);
    }

    private static void requireDriver(Change c, Map<String,Object> r) {
        require(DRIVER.equals(c.role) && c.actor.name().equals(r.get("driver")),"仅获派驾驶员可操作",403);
    }

    static void resetStation(Map<String,Object> r) {
        // Keep the attempted readings and decision history on the original order across a reassignment.
        r.keySet().removeAll(Set.of("siteCheckedAt","siteMismatch","siteCheckIn","factoryCheckIn","preWeigh","scaleId","preWeighError",
                "meteringVersion","measurementMode","meterSummary","handoverId","pumpingAt","driverOpinion"));
    }

    static String task(Map<String,Object> r) {
        if (r.containsKey("pumpingAt")) return "登记实测量";
        if (!r.containsKey("siteCheckedAt") || invalidPreWeigh(r,true)) return "核验站点与类别";
        return "开始接水";
    }

    private static void check(Change c, Map<String,Object> r) {
        boolean direct=net(c.fields);
        if (direct) requireNet(c,r);
        String type=mandatory(c.fields.getOrDefault("actualType",direct?r.get("waterType"):null),"现场废水类别");
        String site=mandatory(r.get("station"),"本站地点");
        String scale=direct?"":mandatory(c.fields.get("scaleId"),"本站秤号");
        String actual=text(c.fields.getOrDefault("station",site));
        if (!site.equals(actual) || !type.equals(r.get("waterType"))) {
            r.remove("siteCheckedAt");
            r.put("siteMismatch",!site.equals(actual)?"站点与联单不符":"废水类别与联单不符");
            c.event(r,"暂停接水",r.get("siteMismatch")+" · "+actual+" · "+type);
            return;
        }
        WaterForms.checkStation(c,r);
        if (direct && invalidPreWeigh(r,true)) {
            var vehicle=c.get("vehicles",mandatory(r.get("plate"),"运输车牌"),"plate");
            require(c.actor.name().equals(vehicle.get("driver")),"车牌与获派驾驶员不符，请先联系调度",409);
            // The attempted reading and its fault stay in weighHistory. The old
            // ticket is no longer the active basis once the driver rechecks the site.
            c.event(r,"重新核验本站",site+" · "+r.get("plate")+" · "+r.getOrDefault("preWeighError","前称不再适用")+" · 改按本站净重登记");
            r.remove("preWeigh");
            r.remove("preWeighError");
        }
        r.remove("siteMismatch");
        r.put("siteCheckedAt",c.now);
        if (direct) r.put("measurementMode","net");
        else {
            r.remove("measurementMode");
            if (!scale.equals(r.get("scaleId"))) r.remove("preWeigh");
            r.put("scaleId",scale);
        }
        c.event(r,"核验站点与类别",site+" · "+type+(direct?" · 本站净重":" · 秤号 "+scale));
    }

    private static void weigh(Change c, Map<String,Object> r) {
        require(r.containsKey("siteCheckedAt"),"请先核验本站与废水类别",409);
        var f=c.fields;
        String plate=mandatory(f.get("plate"),"称重车牌"), scale=mandatory(f.get("scaleId"),"称重秤号");
        String expiry=validDate(f.get("calibration")), evidence=mandatory(f.get("sourceLabel"),"接水前称重凭证号");
        var weight=mass(f.get("weight"),"接水前重量");
        String reason=!plate.equals(r.get("plate"))?"车牌与任务不符":
                !scale.equals(r.get("scaleId"))?"秤号与本站不符":
                expiry.compareTo(TODAY)<0?"称重校准已过期":"";
        var record=map("tripNo",r.get("tripNo"),"station",r.get("station"),"plate",plate,"scaleId",scale,
                "weight",weight,"calibration",expiry,"sourceLabel",evidence,"recordedAt",c.now,
                "operator",c.actor.name(),"unit","吨","reason",reason,"method","地磅登记");
        if (!reason.isEmpty()) {
            r.remove("preWeigh");
            r.put("preWeighError",reason);
        } else {
            r.remove("preWeighError");
            r.put("preWeigh",record);
        }
        history(r,"weighHistory").add(record);
        c.event(r,reason.isEmpty()?"接水前称重":"接水前称重无效",plate+" · "+scale+" · "+measure(weight)+" 吨 · "+evidence+" "+reason);
    }

    private static boolean invalidPreWeigh(Map<String,Object> r,boolean checkExpiry) {
        if (r.containsKey("preWeighError")) return true;
        if (!r.containsKey("preWeigh")) return false;
        return !(r.get("preWeigh") instanceof Map<?,?> before)
                || !Objects.equals(before.get("tripNo"),r.get("tripNo")) || !Objects.equals(before.get("station"),r.get("station"))
                || !Objects.equals(before.get("plate"),r.get("plate")) || !Objects.equals(before.get("scaleId"),r.get("scaleId"))
                || checkExpiry && text(before.get("calibration")).compareTo(TODAY)<0;
    }

    private static Map<?,?> before(Map<String,Object> r) {
        require(r.get("preWeigh") instanceof Map<?,?>, "缺少有效的本站接水前称重，请先补称",409);
        require(!invalidPreWeigh(r,true),"接水前读数不再适用，请重新核验",409);
        return (Map<?,?>)r.get("preWeigh");
    }

    private static void start(Change c, Map<String,Object> r) {
        require(r.containsKey("siteCheckedAt"),"请核对站点和废水类别",409);
        if (net(c.fields)) {
            requireNet(c,r);
            r.put("measurementMode","net");
        } else before(r);
        WaterForms.checkStation(c,r);
        Clearance.requireReady(c.snapshot(),r);
        DispatchChanges.lock(c,r);
        r.put("pumpingAt",c.now);
        r.put("handoverId","JJ-"+r.get("id"));
        c.event(r,"开始接水",r.get("handoverId")+" · "+r.get("tripNo")+" · "+r.get("station"));
    }

    static void measured(Change c, Map<String,Object> r, BigDecimal actual, String proof) {
        if (net(c.fields)) {
            requireNet(c,r);
            if (active(r)) {
                require(r.containsKey("arrivedAt") && r.containsKey("siteCheckedAt") && !r.containsKey("siteMismatch")
                        && r.containsKey("pumpingAt"),"请先核验站点与类别并开始接水",409);
            }
            WaterTrips.requireLoad(c,r,actual);
            WaterPlans.requireAvailable(c,r,actual);
            r.putAll(map("measurementMode","net","measuredBy",c.actor.name()));
            if (active(r)) StationReadings.compare(c,r,actual);
            return;
        }
        if (!active(r)) return;
        requireDriver(c,r);
        require(r.containsKey("pumpingAt"),"请先核验接水前称重并开始接水",409);
        var pre=before(r);
        var f=c.fields;
        require(Objects.equals(f.get("plate"),pre.get("plate")) && Objects.equals(f.get("scaleId"),pre.get("scaleId")),
                "请核对同车同秤的前后读数",409);
        require(!Boolean.TRUE.equals(f.get("interference")) && !"有其他装卸".equals(f.get("interference")),
                "其他装卸干扰主计量，请补测",409);
        require(!proof.equals(pre.get("sourceLabel")), "接水前后凭证须分别留存",409);
        var after=mass(f.get("afterWeight"),"接水后重量");
        require(after.subtract(decimal(pre.get("weight"))).compareTo(actual)==0, "实测量应等于接水后减接水前重量，请核实并补测",409);
        String opinion=mandatory(f.get("driverOpinion"),"驾驶员本人意见");
        r.remove("measurementMode");
        r.putAll(map("afterWeight",after,"driverOpinion",opinion,"driverOpinionAt",c.now,"measuredBy",c.actor.name()));
        history(r,"weighHistory").add(map("tripNo",r.get("tripNo"),"station",r.get("station"),"plate",r.get("plate"),
                "scaleId",r.get("scaleId"),"weight",after,"unit","吨","calibration",pre.get("calibration"),
                "sourceLabel",proof,"recordedAt",c.now,"operator",c.actor.name(),"method","接水后地磅登记"));
        StationReadings.compare(c,r,actual);
    }

    static void requireMeasured(Change c, Map<String,Object> r) {
        if (!active(r)) return;
        requireDriver(c,r);
        boolean recorded=net(r) ? NET_SOURCE.equals(r.get("verifiedSource")) && r.get("verifiedAmount")!=null
                && c.actor.name().equals(r.get("measuredBy")) : r.get("afterWeight")!=null && r.containsKey("driverOpinion");
        require(r.containsKey("pumpingAt") && recorded && r.containsKey("verifiedAt")
                && "已核验".equals(r.get("pickupStage")), "请先完成本站计量登记",409);
        require(!Boolean.TRUE.equals(r.get("meterReviewPending")), "多源差值超限，请先由环境局核查标定与读数",409);
    }

    private static void transfer(Change c, Map<String,Object> r) {
        boolean arriving="factoryArrival".equals(c.action);
        if (arriving) requireDriver(c,r);
        else c.allow(CENTER);
        var trip=WaterTrips.stops(c,r);
        require(active(r) && !trip.isEmpty() && (arriving?!r.containsKey("factoryAt"):r.containsKey("factoryAt"))
                && trip.stream().allMatch(s -> "转移中".equals(s.get("status")) && Boolean.TRUE.equals(s.get("tripReady"))
                && s.get("collected")!=null && !s.containsKey("routeNotice") && s.containsKey("toFactoryAt") && s.containsKey("departedAt")),
                "需所有有效站点均已收运离站，到厂只登记一次",409);
        var expected=trip.stream().map(s -> text(s.get("id"))).toList();
        var ids=c.fields.getOrDefault("manifestIds",arriving?expected:null);
        require(ids instanceof List<?> list && list.size()<=500,"请核对移交清单");
        var submitted=((List<?>)ids).stream().map(x -> mandatory(x,"移交联单号")).toList();
        var difference=new ArrayList<String>();
        for (String id:expected) if (!submitted.contains(id)) difference.add("漏单 "+id);
        var seen=new HashSet<String>();
        for (String id:submitted) {
            if (!seen.add(id)) difference.add("重复 "+id);
            if (!expected.contains(id)) difference.add("非本车有效单 "+id);
        }
        for (var stop:trip) {
            if (arriving) {
                stop.putAll(map("factoryAt",c.now,"factoryDay",TODAY,"factoryBy",c.actor.name()));
                TransportFeedback.checkIn(c,stop,"factoryCheckIn");
            }
            stop.putAll(map("transferList",submitted, "transferIssues",difference));
            history(stop,"transferHistory").add(map("at",c.now,"by",c.actor.name(),"ids",submitted,"issues",difference));
            c.touch(KEY,stop);
            c.event(stop,arriving?"到厂打卡":"复查移交清单",difference.isEmpty()?"清单一致 · "+expected.size()+" 单":"清单待核实 · "+difference.size()+" 项");
        }
    }

    static void beforeReceive(Change c, Map<String,Object> r,List<Map<String,Object>> trip) {
        if (!active(r)) return;
        require(trip.stream().allMatch(s -> s.containsKey("factoryAt") && s.get("transferIssues") instanceof List<?> issues && issues.isEmpty()),
                "请先完成到厂打卡，核实移交清单差异后再接收",409);
        if (c.fields.containsKey("destination")) require(Objects.equals(r.get("destination"),c.fields.get("destination")),
                "接收单位与联单不符",409);
    }

    private static void startProcessing(Change c,Map<String,Object> r) {
        c.allow(CENTER);
        var trip=WaterTrips.stops(c,r);
        for (var stop:trip) {
            require("已接收".equals(stop.get("status")) && stop.get("processingAt")==null
                    && stop.get("disposed")==null && stop.get("receipt")==null, "请核实整车接收及开工状态，不可重复开工",409);
            stop.putAll(map("processingAt",c.now,"processingBy",c.actor.name()));
            c.touch(KEY,stop);
            c.event(stop,"开始处理",text(stop.get("receiveId")));
        }
    }

    private static boolean incomplete(Change c,Map<String,Object> row) {
        require("已接收".equals(row.get("status")) && !row.containsKey("receipt") && row.containsKey("receiveId"),
                "仅可更新已接收且未出具回执的记录",409);
        var draft=new LinkedHashMap<String,Object>();
        for (String key:List.of("disposeDay","disposed","discharge","destinationAfter")) {
            Object value=c.fields.get(key);
            if (text(value).isEmpty() && row.get("processingDraft") instanceof Map<?,?> previous)
                value=previous.get(key);
            if (!text(value).isEmpty()) draft.put(key,text(value));
        }
        if (draft.size()==4) {
            c.fields.putAll(draft);
            return false;
        }
        require(!"saveAndIssueReceipt".equals(c.action) && row.get("disposed")==null,
                "出具回执前请补全处理日期、实际处理量、排放情况及处理去向");
        require(!draft.isEmpty(),"请先登记处理记录");
        if (draft.containsKey("disposeDay")) {
            String day=validDate(draft.get("disposeDay"));
            require(day.compareTo(text(row.get("receiveDay")))>=0 && day.compareTo(TODAY)<=0,"请核对处理日期");
        }
        if (draft.containsKey("disposed")) draft.put("disposed",mass(draft.get("disposed"),"实际处理量"));
        for (var stop:WaterTrips.stops(c,row)) {
            stop.put("processingDraft",draft);
            var versions=history(stop,"receiptDrafts");
            var revision=new LinkedHashMap<>(draft);
            revision.putAll(map("version",versions.size()+1,"receiveId",stop.get("receiveId"),"at",c.now));
            versions.add(revision);
            c.touch(KEY,stop);
            c.event(stop,"暂存处理草稿",text(stop.get("receiveId")));
        }
        return true;
    }

    static void saveResult(Change c,Map<String,Object> r) {
        c.allow(CENTER);
        require(!active(r) || r.containsKey("processingAt"),"整车实际开工后才可登记处理结果",409);
        if (active(r) && incomplete(c,r)) return;
        WaterTrips.saveResult(c,r);
        for (var stop:WaterTrips.stops(c,r)) {
            stop.remove("processingDraft");
            var versions=history(stop,"receiptDrafts");
            versions.add(map("version",versions.size()+1,"receiveId",stop.get("receiveId"),"at",c.now,
                    "disposed",stop.get("disposed"),"disposeDay",stop.get("disposeDay"),"discharge",stop.get("discharge"),
                    "destinationAfter",stop.get("destinationAfter")));
        }
    }
}
