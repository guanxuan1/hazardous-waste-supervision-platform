package cn.waste.regulation.domain;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static cn.waste.regulation.domain.Values.*;

/** Validate all selections against the same snapshot and reserve each load before checking the next. */
final class DispatchPlan {
    private DispatchPlan() {}

    static String select(Map<String, Object> row, Object value) {
        String metric = mandatory(value, "路线策略");
        require(Set.of("km", "mins").contains(metric), "未知路线策略");
        row.put("routeMetric", metric);
        return metric.equals("km") ? "里程最短" : "用时最短";
    }

    static void apply(Change c) {
        c.allow("调度员");
        require(c.id.isEmpty(), "批量调度请使用任务清单");
        if (!(c.fields.get("assignments") instanceof List<?> items) || items.isEmpty()) {
            throw new RuleViolation(400, "请选择待派车任务");
        }
        var seen = new HashSet<String>();
        var metrics = new java.util.HashMap<String, String>();
        for (Object item : items) {
            if (!(item instanceof Map<?, ?> assignment)) {
                throw new RuleViolation(400, "派车清单格式不正确");
            }
            String id = mandatory(assignment.get("id"), "批次编号");
            require(seen.add(id), "任务重复：" + id);
            var batch = c.get("batches", id);
            require("待派车".equals(batch.get("status")), id + " 已不在待派车阶段", 409);
            String strategy = select(batch, assignment.get("metric"));
            String plate = mandatory(assignment.get("plate"), "车牌号");
            require(metrics.computeIfAbsent(plate, k -> strategy).equals(strategy), "同车任务须选择相同策略");
            String detail = BatchWorkflow.assign(c, batch, assignment);
            batch.put("status", "已派车");
            c.touch("batches", batch);
            c.event(batch, "派车", detail + " · 批量调度 · " + strategy);
        }
    }
}
