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

    /** Compute again under the write lock. Never trust route or weight fields from a client. */
    private static void adopt(Change c) {
        if (!(c.fields.get("ids") instanceof List<?> ids)) throw new RuleViolation(400, "请提供任务编号数组");
        String metric = mandatory(c.fields.get("metric"), "路线策略");
        require(Set.of("km", "mins").contains(metric), "未知路线策略");
        var result = LoadOptimizer.run(c.snapshot(), ids.stream().map(Values::text).toList());
        var plan = history(result, "plans").stream().filter(p -> metric.equals(p.get("metric"))).findFirst().orElseThrow();
        require(Boolean.TRUE.equals(plan.get("feasible")), "没有覆盖全部任务的可行方案", 409);
        for (var group : history(plan, "groups")) {
            for (Object id : (List<?>) group.get("order")) {
                var member = c.get("batches", text(id));
                member.put("plannedRoute", map("metric", metric, "trip", group, "version", c.snapshot().version()));
                if ("已派车".equals(member.get("status"))) {
                    select(member, metric);
                    c.touch("batches", member);
                    c.event(member, "更新拼车顺序", text(group.get("plate")) + " · " + metric);
                }
            }
            for (Object id : (List<?>) group.get("added")) {
                var batch = c.get("batches", text(id));
                String label = select(batch, metric);
                String detail = BatchWorkflow.assign(c, batch, group);
                batch.put("status", "已派车");
                batch.put("dispatchDecision", map("version", c.snapshot().version(), "account", c.account,
                        "time", c.now, "metric", metric, "trip", group, "result", result, "note", c.note));
                c.touch("batches", batch);
                c.event(batch, "派车", detail + " · " + LoadOptimizer.MODEL + " · " + label);
            }
        }
    }

    static void apply(Change c) {
        c.allow("调度员");
        require(c.id.isEmpty(), "批量调度请使用任务清单");
        if (c.action.equals("adoptPlan")) {
            adopt(c);
            return;
        }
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
