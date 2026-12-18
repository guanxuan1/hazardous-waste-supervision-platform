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
        var ids = new HashSet<>();
        alerts.stream().filter(a -> ref.equals(a.get("id"))).forEach(a -> ids.add(a.get("batch")));
        var matches = state.data().get("batches").stream().filter(b ->
                ids.contains(b.get("id")) || ref.equals(b.get("id")) || ref.equals(b.get("manifest"))
                || ref.equals(b.get("receipt")) || ref.equals(task(b))
                || (b.get("invalidReceipts") instanceof List<?> old && old.contains(ref))).toList();
        require(!matches.isEmpty(), "找不到对应批次", 404);
        require(matches.size() == 1, "编号匹配多个批次，请按批次号核对", 409);
        var b = matches.getFirst();
        var issues = alerts.stream().filter(a -> b.get("id").equals(a.get("batch"))).toList();
        var obs = observations(b);
        var parties = confirmed(b);
        var files = history(b, "files").stream().filter(f -> !text(b.get("receipt")).isEmpty()
                && b.get("receipt").equals(f.get("receipt"))).toList();
        var stages = List.of(
            stage("试剂消耗", obs.stream().anyMatch(o -> "reagent".equals(o.get("kind"))), "按本批分摊"),
            stage("产废监测", obs.stream().anyMatch(o -> "monitor".equals(o.get("kind"))
                    && "有效".equals(o.get("quality"))), "点位有效读数"),
            stage("申报审批", !Set.of("已退回", "待审批").contains(b.get("status")), b.get("amount") + " 吨"),
            stage("批次建立", true, b.get("id")),
            stage("收运预约", !text(b.get("slot")).isEmpty(), b.get("slot")),
            stage("任务派车", !task(b).isEmpty(), b.get("plate")),
            stage("现场计量", b.get("handover") != null && !TraceChecks.validMeters(b).isEmpty(),
                    TraceChecks.validMeters(b).size() + " 个有效来源"),
            stage("在途定位", obs.stream().anyMatch(o -> "gps".equals(o.get("kind"))), "运输时段定位点"),
            stage("末端签收", b.get("received") != null, b.get("destination")),
            stage("处置回执", "已处置".equals(b.get("status")) && !text(b.get("receipt")).isEmpty(), b.get("receipt")),
            stage("联单确认", parties.containsAll(PARTIES), parties.size() + " / 3 方"),
            stage("凭证回传", !files.isEmpty(), files.size() + " 份当前回执附件"));
        long complete = stages.stream().filter(s -> Boolean.TRUE.equals(s.get("done"))).count();
        long open = issues.stream().filter(a -> !"已办结".equals(a.get("status"))).count();
        var forecast = state.data().get("dossiers").stream()
                .filter(p -> "weekly".equals(p.get("kind")) && p.get("id").equals(b.get("weeklyPlanId")))
                .findFirst().orElse(null);
        return map("weeklyPlan", forecast, "version", state.version(), "batch", b, "task", task(b), "stages", stages, "complete", complete,
                "closed", complete == stages.size() && open == 0, "openCases", open, "issues", issues,
                "confirmed", parties, "checks", TraceChecks.calculate(b), "observations", obs,
                "invalidReference", b.get("invalidReceipts") instanceof List<?> old && old.contains(ref));
    }

    private static Map<String,Object> stage(String name, boolean done, Object detail) {
        return map("name", name, "done", done, "detail", text(detail));
    }
}
