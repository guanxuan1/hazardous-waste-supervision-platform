package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.RegulationPolicy.*;

/** §2.3.8. A physical event can exist even when its evidence is insufficient for billing. */
public final class Clearance {
    private Clearance() {}
    private static boolean water(Map<String,Object> r) { return "pickup".equals(r.get("kind")); }

    static boolean linked(Map<String,Object> r, Map<String,Object> alert) {
        return r.get("id").equals(alert.get(water(r) ? "source" : "batch"));
    }

    static boolean permitted(Map<String,Object> r) {
        return r.get("permitCheck") instanceof Map<?,?> p && p.get("destination").equals(r.get("destination"))
                && p.get("scope").equals(scope(r)) && text(p.get("expiry")).compareTo(serviceDay(r))>=0;
    }

    static List<String> preflight(Registry reg, Map<String,Object> r) {
        List<String> missing = new ArrayList<>();
        if (!determined(r)) missing.add(HOLD);
        if (text(r.get("destination")).isEmpty()) missing.add("预约接收单位");
        else if (!permitted(r)) missing.add("接收单位资质待核验");
        if (!water(r) && !monitor(r)) missing.add("产废点有效监测记录");
        if (reg.data().get("alerts").stream().anyMatch(a -> linked(r,a) && !"已办结".equals(a.get("status"))))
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
        requireReady(c.snapshot(),r);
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
                && !text(r.get("driver")).isEmpty() && !text(r.get("licence")).isEmpty();
        if (!manifest) missing.add("收水联单确认");
        if (r.get("disposed")==null || text(r.get("receipt")).isEmpty()) missing.add("处置回执");
        if (proofTime(r).isEmpty()) missing.add("凭证回传");
        return map("closed",missing.isEmpty(),"missing",missing,"meterReady",measured,"manifestReady",manifest);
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
            case "verifyPermit" -> verify(c,r);
            case "waterReceipt" -> {
                c.allow("处置员");
                require(water(r) && "已接收".equals(r.get("status")) && r.get("disposed")==null,"须为已接收未登记处置的收水联单",409);
                var receipt = mandatory(c.fields.get("receipt"),"处置回执");
                BatchIndex.checkReceipt(c, receipt);
                var amount = mass(c.fields.get("disposed"),"处理量");
                require(amount.compareTo(decimal(r.get("received")))==0,"请按本联单实际接收量登记处理量");
                r.putAll(map("receipt",receipt,"disposed",amount,"disposedAt",c.now,"method",mandatory(c.note,"处理依据")));
                c.event(r,"收水处置回执",receipt+" · "+amount+" 吨 · "+c.note);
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
                r.put("billing",state);
                history(r,"billHistory").add(map("state",state,"time",c.now,"account",c.account,
                        "receipt",r.get("receipt"),"amount",r.get("disposed"),"note",mandatory(c.note,"对账依据")));
                c.event(r,confirm?"确认对账":"发起对账",r.get("receipt")+" · "+r.get("disposed")+" 吨 · "+c.note);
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
            if (Set.of("待派车","处理中心确认").contains(row.get("status")) && preflight(c.snapshot(),row).isEmpty())
                row.putIfAbsent("readyAt",c.now);
            if (Set.of("已派车","待转移").contains(row.get("status")) && row.containsKey("readyAt"))
                row.putIfAbsent("assignedAt",c.now);
            if (Boolean.TRUE.equals(describe(c.snapshot(),row).get("closed"))) row.putIfAbsent("eligibleAt",c.now);
            else {
                row.remove("eligibleAt");
                if (Set.of("待企业确认","已确认").contains(text(row.get("billing")))) {
                    row.put("billing","待更正");
                    history(row,"billHistory").add(map("state","待更正","time",c.now,"note","证据或工单状态变化"));
                    c.event(row,"暂停对账","重新核验当前证据与工单","系统");
                }
            }
            c.touch(key,row);
        }
    }
}
