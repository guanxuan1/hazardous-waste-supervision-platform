package cn.waste.regulation.domain;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** Read-only inputs to the solver. Preview and adoption parse exactly the same options. */
record DispatchCriteria(String plate, boolean ordered, List<Integer> weights) {
    static final int SHIFT_MINUTES = 8 * 60; // Local demonstration shift, not a live duty register.
    static final DispatchCriteria DEFAULT = new DispatchCriteria("", false, List.of(25, 25, 20, 15, 15));
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");

    static DispatchCriteria parse(Map<String,Object> input) {
        Object order = input.getOrDefault("ordered", false);
        require(order instanceof Boolean || "true".equals(order) || "false".equals(order),
                "执行顺序参数须为 true 或 false");
        String raw = text(input.get("weights"));
        var weights = raw.isEmpty() ? DEFAULT.weights : Arrays.stream(raw.split(",", -1))
                .map(s -> {
                    require(s.matches("[0-9]{1,3}"), "评分权重须为非负整数");
                    return Integer.parseInt(s);
                }).toList();
        require(weights.size() == 5 && weights.stream().mapToInt(Integer::intValue).sum() == 100,
                "请提供距离、时间窗口、利用率、成本和路线风险五个权重，合计 100%");
        return new DispatchCriteria(text(input.get("plate")), Boolean.parseBoolean(order.toString()), weights);
    }

    static String clock(long minute) {
        return LocalTime.MIN.plusMinutes(minute).format(CLOCK);
    }

    /** Deduplicate a completed trip shared by several batches. For older trips use the reserved window. */
    static Map<String,Integer> completedMinutes(List<Map<String,Object>> batches, String driver) {
        var days = new HashMap<String,Integer>();
        var seen = new HashSet<String>();
        for (var b : batches) {
            if (!driver.equals(b.get("driver")) || !Set.of("已签收", "已处置").contains(b.get("status"))) continue;
            String slot = LoadOptimizer.normalizeSlot(b.get("slot"));
            var m = LoadOptimizer.SLOT.matcher(slot);
            if (!m.matches()) continue;
            String key = text(b.get("plate")) + "/" + slot;
            int minutes = (Integer.parseInt(m.group(4))-Integer.parseInt(m.group(2)))*60
                    + Integer.parseInt(m.group(5))-Integer.parseInt(m.group(3));
            if (b.get("plannedRoute") instanceof Map<?,?> plan && plan.get("trip") instanceof Map<?,?> trip
                    && trip.get("mins") instanceof Number duration) {
                key += "/" + plan.get("version");
                minutes = duration.intValue();
            }
            if (!text(b.get("tripId")).isEmpty()) key = text(b.get("tripId"));
            if (seen.add(key)) days.merge(m.group(1), Math.max(minutes, 0), Integer::sum);
        }
        return days;
    }

    double score(List<Double> values) {
        double sum = 0;
        for (int i = 0; i < weights.size(); i++) sum += values.get(i) * weights.get(i);
        return sum / 100;
    }

    static Map<String,Object> check(String key, String label, String detail, boolean feasible, Map<String,String> failures) {
        boolean hard = !key.equals("route");
        String status = !hard ? "待复核" : feasible ? "通过" : failures.containsKey(key) ? "不通过" : "待复核";
        return map("key", key, "label", label, "hard", hard, "status", status,
                "detail", hard && !feasible ? failures.getOrDefault(key, "方案未成行，需重新核对") : detail);
    }
}
