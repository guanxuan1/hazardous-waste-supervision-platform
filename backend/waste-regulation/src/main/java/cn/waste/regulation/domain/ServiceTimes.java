package cn.waste.regulation.domain;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** Read only completed jobs in this authorized snapshot. Never infer an arrival from a booking or ETA. */
final class ServiceTimes {
    private static final int MINIMUM = 10;
    private static final int REQUIRED = 3;
    private final Map<String,List<Long>> seconds = new HashMap<>();

    record Estimate(String scene, int minutes, int samples, String source, String basis) {
        Map<String,Object> describe(String id) {
            return map("id", id, "minutes", minutes, "scene", scene, "samples", samples,
                    "source", source, "basis", basis);
        }
    }

    ServiceTimes(List<Map<String,Object>> batches) {
        for (var row : batches) {
            if (!"已签收".equals(row.get("status")) && !"已处置".equals(row.get("status"))) continue;
            long elapsed = elapsedSeconds(row);
            if (elapsed <= 0) continue;
            try {
                String scene = scene(mandatory(row.get("code"), "废物代码"),
                        mass(row.get("amount"), "申报量").movePointRight(3).longValueExact());
                seconds.computeIfAbsent(scene, ignored -> new ArrayList<>()).add(elapsed);
            } catch (RuleViolation ignored) {
                // An incomplete legacy declaration is not a sample for any mass band.
            }
        }
        seconds.values().forEach(values -> values.sort(Long::compare));
    }

    private static String scene(String code, long kg) {
        return code + (kg <= 2000 ? " · ≤2 吨" : kg <= 5000 ? " · >2 至 5 吨" : " · >5 吨");
    }

    Estimate estimate(String code, long kg) {
        String scene = scene(code, kg);
        List<Long> values = seconds.getOrDefault(scene, List.of());
        int n = values.size();
        if (n < REQUIRED) return new Estimate(scene, MINIMUM, n, "demo",
                "有效样本不足 " + REQUIRED + " 批，采用演示保底 " + MINIMUM + " 分钟");
        // Take the median before rounding, including the two central observations for an even count.
        long twiceMedian = values.get((n - 1) / 2) + values.get(n / 2);
        int minutes = (int)Math.ceilDiv(twiceMedian, 120L);
        return new Estimate(scene, Math.max(MINIMUM, minutes), n, "history",
                "到达至离开中位数向上取整 " + minutes + " 分钟" + (minutes < MINIMUM ? "，按 10 分钟保底" : ""));
    }

    private static long elapsedSeconds(Map<String,Object> row) {
        if (!(row.get("events") instanceof List<?> events)) return 0;
        List<String> steps = List.of("司机到达", "现场交接", "司机离开");
        LocalDateTime arrival = null, previous = null;
        int step = 0;
        boolean invalid = false;
        for (var item : events) {
            if (!(item instanceof Map<?,?> event)) continue;
            Object action = event.get("action");
            if ("派车".equals(action) || "改派".equals(action)) {
                step = 0;
                arrival = previous = null;
                invalid = false;
                continue;
            }
            if (!(action instanceof String name) || !steps.contains(name)) continue;
            if (step >= steps.size() || !steps.get(step).equals(name) || !(event.get("time") instanceof String raw)) {
                invalid = true;
                continue;
            }
            try {
                LocalDateTime at = LocalDateTime.parse(raw.replace(' ', 'T'));
                if (previous != null && !at.isAfter(previous)) invalid = true;
                if (step == 0) arrival = at;
                previous = at;
                step++;
            } catch (DateTimeParseException ignored) {
                invalid = true;
            }
        }
        if (invalid || step != steps.size()) return 0;
        long duration = Duration.between(arrival, previous).getSeconds();
        return duration <= DispatchCriteria.SHIFT_MINUTES * 60L ? duration : 0;
    }
}
