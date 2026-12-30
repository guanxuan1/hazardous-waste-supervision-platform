package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.RegulationPolicy.*;

/** §2.3.8. A physical event can exist even when its evidence is insufficient for billing. */
public final class Clearance {
    private Clearance() {}
    private static boolean water(Map<String,Object> r) { return "pickup".equals(r.get("kind")); }

    // Older demo seeds raised an automatic alarm solely for the difference after on-board treatment.
    // Keep all manually reported, investigated and disputed cases in their original workflow.
    public static boolean obsoleteWeighingSample(Map<String,Object> alert) {
        return "收水联单量差".equals(alert.get("type")) && "待核查".equals(alert.get("status"))
                && text(alert.get("source")).startsWith("YW-")
                && text(alert.get("reason")).contains("吨，接收 ")
                && alert.get("events") instanceof List<?> events && events.size() == 1
                && events.get(0) instanceof Map<?,?> event && "系统".equals(event.get("role"))
                && "生成预警".equals(event.get("action"));
    }

    static boolean linked(Map<String,Object> r, Map<String,Object> alert) {
        return !(water(r) && obsoleteWeighingSample(alert)) && r.get("id").equals(alert.get(water(r) ? "source" : "batch"));
    }

    static boolean permitted(Map<String,Object> r) {
        return r.get("permitCheck") instanceof Map<?,?> p && Objects.equals(p.get("destination"),r.get("destination"))
                && scope(r).equals(p.get("scope")) && text(p.get("expiry")).compareTo(serviceDay(r))>=0;
    }

    static List<String> preflight(Registry reg, Map<String,Object> r) {
        List<String> missing = new ArrayList<>();
        if (!determined(r)) missing.add(HOLD);
        if (text(r.get("destination")).isEmpty()) missing.add("预约接收单位");
        else if (!permitted(r)) missing.add("接收单位资质待核验");
        if (!water(r) && !monitor(r)) missing.add("产废点有效监测记录");
        if (reg.data().get("alerts").stream().anyMatch(a -> linked(r,a) && !"已办结".equals(a.get("status"))
                && !(water(r) && "产业中心".equals(a.get("handling")))))
            missing.add("关联异常待复核");
        return missing;
    }

    static void requireReady(Registry reg, Map<String,Object> r) {
        var missing = preflight(reg,r);
        require(missing.isEmpty(), r.get("id")+" 暂停派车或交接："+String.join("、",missing),409);
    }

    static boolean monitor(Map<String,Object> r) {
        return TraceInput.observations(r).stream().filter(o -> "monitor".equals(o.get("kind")))
                .reduce((a,b) -> b).map(o -> "有效".equals(o.get("quality"))).orElse(false);
    }

    static boolean photo(Map<String,Object> r) {
        return r.get("files")!=null && history(r,"files").stream().anyMatch(f ->
                "现场影像".equals(f.get("purpose")) && !text(f.get("sha256")).isBlank()
                && Objects.equals(f.get("task"),water(r)?r.get("id"):TraceInput.task(r)));
    }

    static String proofTime(Map<String,Object> r) {
        if (r.get("files")==null || text(r.get("receipt")).isEmpty()) return "";
        return history(r,"files").stream().filter(f -> "处置凭证".equals(f.get("purpose"))
                && r.get("receipt").equals(f.get("receipt")) && !text(f.get("sha256")).isEmpty()
                && r.get("received")!=null && f.get("received")!=null
                && decimal(r.get("received")).compareTo(decimal(f.get("received")))==0)
                .map(f -> text(f.get("time"))).min(String::compareTo).orElse("");
    }

    static String purpose(Change c, Map<String,Object> r) {
        String purpose = text(c.fields.get("purpose"));
        if (purpose.isEmpty()) return "其他佐证";
        if (purpose.equals("现场影像")) {
            c.allow("企业经办人","驾驶员","处置员");
            if (water(r) && "待转移".equals(r.get("status")) && r.containsKey("pickupStage")) {
                c.allow("驾驶员");
                WaterRecords.requireSiteCheck(r);
            }
            require(water(r) ? Set.of("待转移","转移中","已接收").contains(r.get("status")) :
                    !TraceInput.task(r).isEmpty() && ("到达".equals(r.get("driverNode")) || r.get("handover")!=null),
                    "请先登记到达或核对收水联单",409);
            require(c.evidence().mime().startsWith("image/"),"现场影像限 PNG 或 JPEG");
        } else if (purpose.equals("处置凭证")) {
            c.allow("处置员");
            require(r.get("disposed")!=null && !text(r.get("receipt")).isEmpty(),"请先登记处置和当前回执",409);
        } else require("其他佐证".equals(purpose),"未知附件用途");
        return purpose;
    }

    static void handover(Change c, Map<String,Object> r) {
        if (water(r) && r.containsKey("handoverAlert")) {
            // Open handover objections hold billing only. A transfer still has to be recorded.
            require(determined(r) && permitted(r),"请先核实性质和接收资质",409);
            require(c.rows("alerts").stream().noneMatch(a -> linked(r,a) && !"已办结".equals(a.get("status"))
                    && !"产业中心".equals(a.get("handling"))
                    && !Objects.equals(a.get("id"),r.get("handoverAlert"))),"请先复核其他关联异常",409);
        } else requireReady(c.snapshot(),r);
        require(photo(r),"请先上传当前任务现场影像",409);
        if (!water(r)) require(!text(r.get("manifest")).isBlank() && !"已退回".equals(r.get("manifestStatus")),
                "请先关联有效联单编号",409);
    }

    static void leave(Map<String,Object> r) {
        var f = new FiveSources(r);
        require(determined(r) && permitted(r),"先完成定性与资质核查",409);
        require(photo(r) && !text(r.get("manifest")).isEmpty() && !"已退回".equals(r.get("manifestStatus"))
                && f.meters.size()==3 && f.calibrated && f.valid("duration") && !f.conflict,
                "离开前请核验影像、联单、称重、液位差、流量及作业时长，定位可在途中补录",409);
    }

    private static Map<String,Object> waterSummary(Registry reg, Map<String,Object> r) {
        var missing = preflight(reg,r);
        if (WaterMaterials.needsReview(r)) missing.add("材料待人工核验");
        // Transport reports and site objections do not erase measured collection. They suspend this bill only.
        if (reg.data().get("alerts").stream().anyMatch(a -> linked(r,a) && "产业中心".equals(a.get("handling"))
                && !"已办结".equals(a.get("status")))) missing.add("待产业中心核实");
        if ("待中心办结".equals(r.get("handoverReview"))) missing.add("交接异议待产业中心办结");
        boolean received = "已接收".equals(r.get("status")) && r.get("received")!=null;
        boolean measured = received && r.get("collected")!=null && !text(r.get("collectSource")).isEmpty()
                && !text(r.get("receiveSource")).isEmpty();
        if (!measured) missing.add("收运和接收计量依据");
        if (r.containsKey("pickupStage")) {
            if (r.get("acceptedAt")==null || r.get("arrivedAt")==null) missing.add("驾驶员接单和到达确认");
            String type=text(r.get("waterType"));
            if (WaterRecords.verifyBeforePhoto(r) && (r.get("verifiedAt")==null || !type.equals(r.get("verifiedType"))
                    || !Objects.equals(r.get("verifiedDay"),r.get("collectDay"))
                    || !Objects.equals(r.get("verifiedSource"),r.get("collectSource"))
                    || r.get("verifiedAmount")==null || r.get("collected")==null
                    || decimal(r.get("verifiedAmount")).compareTo(decimal(r.get("collected")))!=0))
                missing.add("现场核验与收运记录一致");
            if (type.isEmpty() || !type.equals(r.get("collectType")) || !type.equals(r.get("receiveType")))
                missing.add("收运和接收废水类别核对");
        }
        if (!photo(r)) missing.add("现场影像");
        boolean manifest = received && !text(r.get("parent")).isEmpty() && !text(r.get("plate")).isEmpty()
                && !text(r.get("driver")).isEmpty() && (r.containsKey("tripNo") ? r.containsKey("handoverAt")
                && r.get("receiveId")!=null : !text(r.get("licence")).isEmpty());
        if (!manifest) missing.add("收水联单确认");
        if (r.get("disposed")==null || text(r.get("receipt")).isEmpty()) missing.add("处置回执");
        if (proofTime(r).isEmpty()) missing.add("凭证回传");
        return map("closed",missing.isEmpty(),"missing",missing,"meterReady",measured,"manifestReady",manifest);
    }

    public static boolean canSimulateCollection(Registry registry, Map<String,Object> batch) {
        return DemoCollection.available(registry, batch);
    }

    public static Map<String,Object> describe(Registry reg, Map<String,Object> r) {
        var evidence = water(r) ? waterSummary(reg,r) : BatchTrace.summary(r,reg.data().get("alerts"));
        evidence.putAll(map("preflight",preflight(reg,r),"photo",photo(r),"permitted",permitted(r),
                "proofAt",proofTime(r),"determined",determined(r)));
        return evidence;
    }

    static boolean command(Change c, Map<String,Object> r) {
        if ("rules".equals(c.key) && "publishMatrix".equals(c.action)) {
            publish(c);
            return true;
        }
        if (r==null || (!"batches".equals(c.key) && !("dossiers".equals(c.key) && water(r)))) return false;
        if (water(r) && r.containsKey("workflowVersion") && Set.of("classify","verifyPermit").contains(c.action))
            require(r.containsKey("requestedAt") || HOLD.equals(r.get("status")),"请由企业发起核查",409);
        switch(c.action) {
            case "dispute" -> dispute(c,r);
            case "classify" -> classify(c,r);
            case "verifyPermit" -> {
                verify(c,r);
                if (water(r)) WaterRecords.submitAuthorized(c,r);
            }
            case "waterReceipt" -> WaterMetering.saveResult(c,r);
            case "disputeBill","reviewBill" -> {
                boolean dispute="disputeBill".equals(c.action);
                c.allow(dispute?"企业经办人":"处置员");
                require(water(r) && (dispute?"待企业确认":"对账待核实").equals(r.get("billing")),"当前不可办理对账异议",409);
                String state=dispute?"对账待核实":"待更正";
                String note=mandatory(c.note,dispute?"异议原因":"核实结果");
                r.put("billing",state);
                history(r,"billHistory").add(map("state",state,"time",c.now,"account",c.account,
                        "billingId",r.get("billingId"),"receipt",r.get("receipt"),"amount",r.get("collected"),"note",note));
                c.event(r,dispute?"提出对账异议":"核实对账异议",note);
            }
            case "reconcile","settle" -> {
                boolean confirm = "settle".equals(c.action);
                if (confirm) c.allow("企业经办人"); else c.allow("处置员");
                var evidence = describe(c.snapshot(),r);
                require(Boolean.TRUE.equals(evidence.get("closed")),"不可对账结算："+evidence.get("missing"),409);
                var previous = text(r.get("billing"));
                require(confirm ? previous.equals("待企业确认") : previous.isEmpty() || previous.equals("待更正"),
                        "对账状态已变化，禁止跳步或重复确认",409);
                String state = confirm ? "已确认" : "待企业确认";
                var amount=water(r)?r.get("collected"):r.get("disposed");
                if (water(r)) {
                    r.put("billingAmount",amount);
                    if(!confirm) r.put("billingId","DZ-"+c.id+"-"+(history(r,"billHistory").size()+1));
                }
                r.put("billing",state);
                history(r,"billHistory").add(map("state",state,"time",c.now,"account",c.account,
                        "billingId",r.get("billingId"),"receipt",r.get("receipt"),"amount",amount,"note",water(r)?c.note:mandatory(c.note,"对账依据")));
                c.event(r,confirm?"确认对账":"发起对账",r.get("receipt")+" · "+amount+" 吨 · "+c.note);
            }
            default -> { return false; }
        }
        return true;
    }

    // Update only changed items and the parent of a changed case. Same transaction as the source evidence.
    static void refresh(Change c) {
        var affected = new LinkedHashMap<String,Map<String,Object>>();
        for (var m : c.mutations()) {
            var r = m.row();
            if (r==null) continue;
            if ("batches".equals(m.kind()) || ("dossiers".equals(m.kind()) && water(r))) affected.put(m.id(),r);
            if ("alerts".equals(m.kind())) for (String key : List.of("batches","dossiers")) {
                for (var parent : c.rows(key)) if (("batches".equals(key)||water(parent)) && linked(parent,r))
                    affected.put(text(parent.get("id")),parent);
            }
        }
        for (var row : affected.values()) {
            String key = water(row)?"dossiers":"batches";
            if (Set.of("待派车","待调度").contains(row.get("status")) && preflight(c.snapshot(),row).isEmpty())
                row.putIfAbsent("readyAt",c.now);
            if (Set.of("已派车","待转移").contains(row.get("status")) && row.containsKey("readyAt"))
                row.putIfAbsent("assignedAt",c.now);
            if (Boolean.TRUE.equals(describe(c.snapshot(),row).get("closed"))) row.putIfAbsent("eligibleAt",c.now);
            else {
                row.remove("eligibleAt");
                if (Set.of("待企业确认","已确认").contains(text(row.get("billing")))) {
                    row.put("billing","待更正");
                    history(row,"billHistory").add(map("state","待更正","time",c.now,"billingId",row.get("billingId"),"note","证据或工单状态变化"));
                    c.event(row,"暂停对账","重新核验当前证据与工单","系统");
                }
            }
            c.touch(key,row);
        }
    }
}
