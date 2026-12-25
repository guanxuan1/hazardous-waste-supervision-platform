package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;

import static cn.waste.regulation.domain.TraceInput.*;
import static cn.waste.regulation.domain.Values.*;

public final class BatchTrace {
    private BatchTrace() {}

    public static Map<String,Object> lookup(Registry state, String reference) {
        String ref = mandatory(reference, "批次、任务、联单、回执或工单号");
        var alerts = state.data().get("alerts");
        var matches = BatchIndex.records(state).filter(b -> BatchLinks.matches(b, ref)).toList();
        require(!matches.isEmpty(), "找不到对应批次", 404);
        if (matches.size() > 1) {
            return map("version", state.version(), "choices", matches.stream().map(b -> map(
                    "batchNo", b.get("batchNo"), "id", b.get("id"), "company", b.get("company"),
                    "status", b.get("status"), "date", b.get("date"))).toList());
        }
        var b = new LinkedHashMap<>(matches.getFirst());
        var evidence = new FiveSources(b);
        b.put("trust", BatchTrust.assess(state, b, evidence));
        if (BatchIndex.water(b)) {
            var issues = alerts.stream().filter(a -> b.get("id").equals(a.get("source"))).toList();
            return map("version", state.version(), "batch", b, "issues", issues);
        }
        var issues = alerts.stream().filter(a -> b.get("id").equals(a.get("batch"))).toList();
        var stages = stages(b, evidence);
        var summary = Clearance.describe(state,b);
        var forecast = state.data().get("dossiers").stream()
                .filter(p -> "weekly".equals(p.get("kind")) && p.get("id").equals(b.get("weeklyPlanId")))
                .findFirst().orElse(null);
        return map("weeklyPlan", forecast, "version", state.version(), "batch", b, "task", task(b), "stages", stages,
                "complete", summary.get("complete"), "closed", summary.get("closed"), "openCases", summary.get("openCases"),
                "evidence", summary, "issues", issues, "confirmed", confirmed(b),
                "checks", TraceChecks.calculate(b, evidence), "observations", observations(b),
                "invalidReference", b.get("invalidReceipts") instanceof List<?> old && old.contains(ref));
    }

    /** Enrich only the already permission-filtered response rows. Do not mutate persisted records. */
    public static void describe(Registry visible) {
        BatchIndex.records(visible).forEach(b -> {
            var evidence = new FiveSources(b);
            b.put("trust", BatchTrust.assess(visible, b, evidence));
        });
    }

    public static Map<String,Object> summary(Map<String,Object> batch, List<Map<String,Object>> alerts) {
        var evidence = new FiveSources(batch);
        return summarize(batch, alerts, stages(batch, evidence), evidence);
    }

    private static List<Map<String,Object>> stages(Map<String,Object> b, FiveSources evidence) {
        var obs = observations(b);
        var parties = confirmed(b);
        String proof = Clearance.proofTime(b);
        boolean lab = RegulationPolicy.LAB.equals(b.get("objectClass"));
        return List.of(
            stage("属性判定", RegulationPolicy.determined(b), text(b.get("objectClass"))),
            stage("试剂消耗", !lab || obs.stream().anyMatch(o -> "reagent".equals(o.get("kind"))), lab ? "按本批分摊" : "不适用"),
            stage("产废监测", Clearance.monitor(b), "最近登记的点位读数"),
            stage("申报审批", !Set.of("已退回","待审批",RegulationPolicy.HOLD).contains(b.get("status")), b.get("amount") + " 吨"),
            stage("批次建立", true, b.getOrDefault("batchNo", b.get("id"))),
            stage("收运预约", !text(b.get("slot")).isEmpty(), b.get("slot")),
            stage("接收资质", Clearance.permitted(b), b.get("destination")),
            stage("任务派车", !task(b).isEmpty(), b.get("plate")),
            stage("现场影像", Clearance.photo(b), task(b)),
            stage("现场计量", b.get("handover") != null && evidence.meters.size() == 3 && evidence.valid("duration"),
                    evidence.meters.size() + " / 3 类重量来源，作业时长" + (evidence.valid("duration") ? "已核" : "待核")),
            stage("在途定位", evidence.valid("gps"), "运输时段定位点"),
            stage("末端签收", b.get("received") != null, b.get("destination")),
            stage("处置回执", "已处置".equals(b.get("status")) && !text(b.get("receipt")).isEmpty()
                    && sameMass(b.get("disposed"), b.get("received")), b.get("receipt")),
            stage("联单确认", !text(b.get("manifest")).isEmpty() && parties.containsAll(PARTIES)
                    && Set.of("已确认", "已办结").contains(text(b.get("manifestStatus"))) && sameMass(b.get("manifestWeight"),b.get("received")),
                    parties.size() + " / 3 方"),
            stage("凭证回传", !proof.isEmpty(), proof.isEmpty() ? "缺当前回执凭证" : proof));
    }

    private static boolean sameMass(Object a, Object b) {
        return a != null && b != null && decimal(a).compareTo(decimal(b)) == 0;
    }

    private static Map<String,Object> summarize(Map<String,Object> b, List<Map<String,Object>> alerts,
                                              List<Map<String,Object>> stages, FiveSources evidence) {
        long complete = stages.stream().filter(s -> Boolean.TRUE.equals(s.get("done"))).count();
        long open = alerts.stream().filter(a -> b.get("id").equals(a.get("batch")) && !"已办结".equals(a.get("status"))).count();
        var missing = new ArrayList<String>();
        for (var stage : stages) if (!Boolean.TRUE.equals(stage.get("done"))) missing.add(text(stage.get("name")));
        if (evidence.meters.size() == 3 && !evidence.calibrated) missing.add("标准不确定度待标定");
        if (evidence.conflict) missing.add(evidence.handoverConflict ? "三源与交接登记量不一致" : "三源计量冲突");
        if (b.get("received") != null && !sameMass(b.get("handover"), b.get("received"))) missing.add("交接与签收量不一致");
        if (b.get("manifestWeight") != null && b.get("received") != null &&
                !sameMass(b.get("manifestWeight"), b.get("received"))) missing.add("联单与签收量不一致");
        if (open > 0) missing.add("待复核工单 " + open + " 单");
        return map("closed", missing.isEmpty(), "complete", complete, "openCases", open,
                "total",stages.size(),"meterReady", evidence.count()==5 && evidence.calibrated && !evidence.conflict,
                "manifestReady",!missing.contains("联单确认"),"missing", missing, "validSources", evidence.count(), "conflict", evidence.conflict,
                "calibrated", evidence.calibrated, "intensity", IntensityCheck.range(b), "model", TraceChecks.VERSION);
    }

    private static Map<String,Object> stage(String name, boolean done, Object detail) {
        return map("name", name, "done", done, "detail", text(detail));
    }
}
