package cn.waste.regulation.domain;

import java.util.ArrayList;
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

    static void route(Change c, Map<String,Object> group) {
        String road = text(group.get("routeMetric"));
        String plate = text(group.get("plate"));
        String tripId = DispatchTrip.open(c.rows("batches"), plate).stream()
                .map(b -> text(b.get("tripId"))).filter(id -> !id.isEmpty()).findFirst()
                .orElseGet(() -> "CC-" + (c.snapshot().version() + 1) + "-" + c.get("vehicles", plate, "plate").get("id"));
        for (Object id : (List<?>) group.get("order")) {
            var member = c.get("batches", text(id));
            member.put("tripId", tripId);
            member.put("plannedRoute", map("metric", road, "trip", group, "version", c.snapshot().version()));
            select(member, road);
            if (DispatchTrip.active(member) && !id.equals(c.id)) {
                c.touch("batches", member);
                c.event(member, "更新拼车顺序", plate + " · " + tripId + " · " + road
                        + ("reassign".equals(c.action) ? " · 改派 " + c.id : ""));
            }
        }
    }

    // Recreate the unconstrained recommendation independently, before any selected job is assigned.
    static Map<String,Object> recommend(Map<String,Object> result) {
        Map<String,Object> best = null;
        for (var plan : history(result, "plans")) {
            if (!Boolean.TRUE.equals(plan.get("feasible"))) continue;
            if (best == null || decimal(plan.get("score")).compareTo(decimal(best.get("score"))) > 0) best = plan;
        }
        return best;
    }

    private static Map<String,Object> choice(Map<String,Object> plan, Map<String,Object> group) {
        return map("metric", plan.get("metric"), "score", plan.get("score"),
                "plate", group.get("plate"), "order", group.get("order"),
                "km", plan.get("km"), "mins", plan.get("mins"), "service", plan.get("service"));
    }

    private static String record(Change c, Map<String,Object> batch, Map<String,Object> result,
                                 Map<String,Object> plan, Map<String,Object> group,
                                 Map<String,Object> best, DispatchCriteria criteria, String reason) {
        var selected = choice(plan, group);
        var changes = new ArrayList<String>();
        Map<String,Object> recommended = null;
        if (best != null) {
            var suggested = history(best, "groups").stream()
                    .filter(g -> ((List<?>) g.get("added")).contains(batch.get("id"))).findFirst().orElseThrow();
            recommended = choice(best, suggested);
            if (!best.get("metric").equals(plan.get("metric"))) changes.add("切换方案");
            if (!suggested.get("plate").equals(group.get("plate"))) changes.add("更换车辆");
            if (!suggested.get("order").equals(group.get("order"))) changes.add("站序或配载变化");
        } else changes.add("默认方案不可用");
        if (!criteria.plate().isEmpty()) changes.add("指定车辆");
        if (criteria.ordered()) changes.add("指定顺序");
        if (!criteria.weights().equals(DispatchCriteria.DEFAULT.weights())) changes.add("调整权重");
        var review = map("recommended", recommended, "selected", selected, "manual", !changes.isEmpty(),
                "changes", changes, "reason", !reason.isEmpty() ? reason : changes.isEmpty() ? "采纳推荐" : "未填写",
                "version", c.snapshot().version(), "account", c.account, "time", c.now, "model", LoadOptimizer.MODEL);
        var reviews = new ArrayList<Object>();
        if (batch.get("dispatchDecision") instanceof Map<?,?> previous) {
            if (previous.get("reviews") instanceof List<?> earlier) reviews.addAll(earlier);
            else if (previous.get("review") != null) reviews.add(previous.get("review"));
        }
        reviews.add(review);
        batch.put("dispatchDecision", map("version", c.snapshot().version(), "account", c.account,
                "time", c.now, "metric", plan.get("metric"), "trip", group, "result", result, "note", reason,
                "review", review, "reviews", reviews));
        return " · " + LoadOptimizer.MODEL + " v" + c.snapshot().version()
                + " · " + (changes.isEmpty() ? "采纳推荐" : String.join("、", changes))
                + " · 本车现场作业 " + group.get("service") + " 分钟";
    }

    static String manual(Change c, Map<String,Object> batch, String plate, String reason) {
        var ids = List.of(text(batch.get("id")));
        boolean existing = "已派车".equals(batch.get("status"));
        var criteria = DispatchCriteria.parse(map("plate", plate));
        var result = LoadOptimizer.compare(c.snapshot(), ids, criteria, existing);
        var selected = history(result, "plans").get("mins".equals(batch.get("routeMetric")) ? 1 : 0);
        if (!Boolean.TRUE.equals(selected.get("feasible"))) {
            throw new RuleViolation(409, "调度不可执行：" + String.join("、",
                    ((List<?>)selected.get("reasons")).stream().map(Values::text).toList()));
        }
        reason = mandatory(reason, "人工调整原因");
        var best = recommend(LoadOptimizer.compare(c.snapshot(), ids, DispatchCriteria.DEFAULT, existing));
        var group = history(selected, "groups").getFirst();
        route(c, group);
        return record(c, batch, result, selected, group, best, criteria, reason);
    }

    /** Compute again under the write lock. Never trust route or weight fields from a client. */
    private static void adopt(Change c) {
        if (!(c.fields.get("ids") instanceof List<?> ids)) throw new RuleViolation(400, "请提供任务编号数组");
        String metric = mandatory(c.fields.get("metric"), "路线策略");
        require(Set.of("km", "mins", "balanced").contains(metric), "未知路线策略");
        var requested = ids.stream().map(Values::text).toList();
        var criteria = DispatchCriteria.parse(c.fields);
        var result = LoadOptimizer.compare(c.snapshot(), requested, criteria, false);
        var plan = history(result, "plans").stream().filter(p -> metric.equals(p.get("metric"))).findFirst().orElseThrow();
        if (!Boolean.TRUE.equals(plan.get("feasible"))) {
            throw new RuleViolation(409, "调度不可执行：" + String.join("、",
                    ((List<?>)plan.get("reasons")).stream().map(Values::text).toList()));
        }
        boolean custom = !criteria.equals(DispatchCriteria.DEFAULT);
        var best = recommend(custom ? LoadOptimizer.run(c.snapshot(), requested) : result);
        // Older clients submit only ids and metric. Current clients always include the preview model.
        boolean legacy = Set.of("ids", "metric", "note").containsAll(c.fields.keySet());
        if (c.fields.containsKey("previewModel")) require(LoadOptimizer.MODEL.equals(c.fields.get("previewModel")),
                "调度模型已更新，请重新计算", 409);
        if (custom || (!legacy && (best == null || !metric.equals(best.get("metric")))))
            mandatory(c.note, "人工调整原因");
        for (var group : history(plan, "groups")) {
            route(c, group);
            for (Object id : (List<?>) group.get("added")) {
                var batch = c.get("batches", text(id));
                String label = switch (metric) {
                    case "km" -> "方案 A · 里程最短";
                    case "mins" -> "方案 B · 用时最短";
                    default -> "方案 C · 综合评分";
                };
                String detail = BatchWorkflow.assign(c, batch, group);
                batch.put("status", "已派车");
                String audit = record(c, batch, result, plan, group, best, criteria, c.note);
                c.touch("batches", batch);
                c.event(batch, "派车", detail + " · " + label + audit + (c.note.isEmpty() ? "" : " · " + c.note));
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
        if (!(c.fields.get("assignments") instanceof List<?> items) || items.isEmpty() || items.size() > 40) {
            throw new RuleViolation(400, "请选择 1 至 40 笔待派车任务");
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
