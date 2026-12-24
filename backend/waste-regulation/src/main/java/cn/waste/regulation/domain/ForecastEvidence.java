package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** Independent evidence streams. Tank percentages, tank volume and mass are never interchangeable. */
final class ForecastEvidence {
    static final int MIN_LEVEL_DAYS = 3;
    static final int MIN_LEDGER_DAYS = 7;
    static final int MAX_PROJECTION_DAYS = 28;
    private final LocalDate end;
    private final Map<LocalDate,Map<String,Object>> ledgers = new TreeMap<>();
    private final Set<LocalDate> disputed = new HashSet<>();
    private final Map<String,TreeMap<LocalDate,Map<String,Object>>> monitors = new TreeMap<>();

    ForecastEvidence(LocalDate end, List<Map<String,Object>> batches) {
        this.end = end;
        for (var b : batches) {
            for (var o : TraceInput.observations(b)) {
                if (text(o.get("recordId")).isBlank() || text(o.get("source")).isBlank()) continue;
                try {
                    if ("ledger".equals(o.get("kind"))) {
                        LocalDate day = LocalDate.parse(text(o.get("day")));
                        if (inside(day) && day.toString().equals(b.get("date"))) addLedger(day, b, o);
                    }
                    if ("monitor".equals(o.get("kind"))) addMonitor(b, o);
                } catch (DateTimeParseException | RuleViolation ignored) {
                    // A malformed legacy observation must not invalidate the full account snapshot.
                }
            }
        }
    }

    private boolean inside(LocalDate day) {
        return !day.isAfter(end) && !day.isBefore(end.minusDays(LabForecast.WINDOW - 1));
    }

    private static Map<String,Object> reference(Map<String,Object> b, Map<String,Object> o) {
        return map("batch", b.get("id"), "source", o.get("source"), "recordId", o.get("recordId"), "at", o.get("at"));
    }

    private void addLedger(LocalDate day, Map<String,Object> b, Map<String,Object> o) {
        // These ledger fields are in tonnes by contract. A second batch at the same site
        // may repeat the opening/closing stock. Do not assume independent daily balances.
        var row = reference(b, o);
        row.put("day", day.toString());
        if (o.get("unit") != null && !"t".equals(o.get("unit"))) {
            disputed.add(day);
            return;
        }
        for (String key : List.of("openingT", "closingT", "transferredT", "treatedT", "generatedT")) {
            if (o.get(key) == null || decimal(o.get(key)).signum() < 0) {
                disputed.add(day);
                return;
            }
            row.put(key, decimal(o.get(key)).stripTrailingZeros());
        }
        BigDecimal derived = decimal(o.get("closingT")).subtract(decimal(o.get("openingT")))
                .add(decimal(o.get("transferredT"))).add(decimal(o.get("treatedT")));
        if (b.get("handover") == null || decimal(o.get("transferredT")).compareTo(decimal(b.get("handover"))) != 0
                || derived.compareTo(decimal(o.get("generatedT"))) != 0) {
            disputed.add(day);
            return;
        }
        var earlier = ledgers.putIfAbsent(day, row);
        if (earlier != null && !earlier.equals(row)) disputed.add(day);
    }

    Map<String,Object> inventory() {
        var valid = ledgers.entrySet().stream().filter(e -> !disputed.contains(e.getKey())).map(Map.Entry::getValue).toList();
        BigDecimal total = valid.stream().map(o -> decimal(o.get("generatedT"))).reduce(BigDecimal.ZERO, BigDecimal::add);
        String reason = valid.isEmpty() ? "缺少可核对的吨制库存台账，无法倒算产废量" : "仅累计平衡通过的台账日，不外推缺失日期";
        if (!disputed.isEmpty()) reason += "，排除 " + disputed.size() + " 天重复、单位不明或不平衡记录";
        // Only contiguous, reconciled day totals are suitable for estimating a production rate.
        BigDecimal recent = BigDecimal.ZERO;
        int consecutive = 0;
        BigDecimal nextOpening = null;
        for (var day = end; ledgers.containsKey(day) && !disputed.contains(day); day = day.minusDays(1)) {
            var row = ledgers.get(day);
            if (nextOpening != null && decimal(row.get("closingT")).compareTo(nextOpening) != 0) break;
            nextOpening = decimal(row.get("openingT"));
            recent = recent.add(decimal(row.get("generatedT")));
            consecutive++;
        }
        BigDecimal generation = consecutive < MIN_LEDGER_DAYS ? null
                : recent.multiply(BigDecimal.valueOf(7)).divide(BigDecimal.valueOf(consecutive), 3, java.math.RoundingMode.HALF_UP);
        return map("generatedT", valid.isEmpty() ? null : total, "days", valid.size(), "samples", valid,
                "consecutiveDays", consecutive, "generatedWeekT", generation,
                "excludedDays", disputed.size(), "reason", reason);
    }

    private void addMonitor(Map<String,Object> b, Map<String,Object> o) {
        if (!"有效".equals(o.get("quality")) || !Boolean.TRUE.equals(o.get("online")) || o.get("levelPct") == null
                || o.get("unit") != null && !"%".equals(o.get("unit"))) return;
        var at = LocalDateTime.parse(text(o.get("at")).replace(' ', 'T'));
        LocalDate day = at.toLocalDate();
        if (!inside(day) || LocalDate.parse(text(o.get("calibratedUntil"))).isBefore(day)) return;
        double level = decimal(o.get("levelPct")).doubleValue();
        if (level < 0 || level > 100) return;
        var row = reference(b, o);
        row.put("levelPct", level);
        row.put("at", at.toString());
        row.put("calibratedUntil", o.get("calibratedUntil"));
        monitors.computeIfAbsent(text(o.get("source")), k -> new TreeMap<>()).merge(day, row,
                (a, next) -> text(a.get("at")).compareTo(text(next.get("at"))) > 0 ? a : next);
    }

    Map<String,Object> levelTrend(double limit) {
        var result = map("limitPct", limit > 100 ? null : limit, "dailyPct", null, "warningDate", null,
                "fullDate", null, "samples", List.of(), "reason", "需同一在线校准设备连续 3 天的有效液位百分比");
        // Extend only the most recent filling cycle, stopping at a withdrawal or missing day.
        var days = monitors.values().stream().filter(s -> s.containsKey(end))
                .max(Comparator.comparing(s -> text(s.get(end).get("at")))).orElse(null);
        if (days == null) return result;
        var samples = new ArrayList<Map<String,Object>>();
        var increases = new ArrayList<Double>();
        double current = (double) days.get(end).get("levelPct");
        double next = current;
        for (LocalDate day = end; days.containsKey(day); day = day.minusDays(1)) {
            var sample = days.get(day);
            double pct = (double) sample.get("levelPct");
            if (pct > next) break;
            if (!samples.isEmpty()) increases.add(next - pct);
            samples.addFirst(sample);
            next = pct;
        }
        result.put("samples", samples);
        result.put("currentPct", current);
        if (current >= limit) result.put("warningDate", end.toString());
        if (current >= 100) result.put("fullDate", end.toString());
        if (samples.size() < MIN_LEVEL_DAYS) return result;
        Collections.sort(increases);
        int n = increases.size();
        double slope = (increases.get((n - 1) / 2) + increases.get(n / 2)) / 2;
        if (slope <= 0) {
            result.put("reason", "液位未持续上升，暂停外推");
            return result;
        }
        result.put("dailyPct", LabForecast.round(slope));
        if (limit <= 100) result.put("warningDate", project(limit, current, slope));
        result.put("fullDate", project(100, current, slope));
        result.put("reason", "按日增幅中位数外推，假设期间无清运，最多估算 28 天");
        return result;
    }

    private String project(double target, double current, double slope) {
        double days = Math.max(0, Math.ceil((target - current) / slope - 1e-10));
        return days > MAX_PROJECTION_DAYS ? null : end.plusDays((long) days).toString();
    }
}
