package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

import static cn.waste.regulation.domain.TraceInput.*;
import static cn.waste.regulation.domain.Values.*;

/** Null means no comparable evidence. All differences are in tonnes. */
final class TraceChecks {
    static final String VERSION = "trace-1.0";
    private TraceChecks() {}

    static List<Map<String,Object>> validMeters(Map<String,Object> b) {
        var sources = new LinkedHashMap<String, Map<String,Object>>();
        for (var o : observations(b)) {
            if (!METERS.contains(o.get("kind")) || !"有效".equals(o.get("quality"))) continue;
            // One device contributes at most one reading. A late packet cannot replace a newer reading.
            sources.merge(text(o.get("source")), o,
                    (old, next) -> text(old.get("at")).compareTo(text(next.get("at"))) > 0 ? old : next);
        }
        return List.copyOf(sources.values());
    }

    private static BigDecimal difference(Object left, Object right) {
        return left == null || right == null ? null : decimal(left).subtract(decimal(right));
    }

    private static BigDecimal ledger(Map<String,Object> o) {
        return decimal(o.get("openingT")).add(decimal(o.get("generatedT")))
                .subtract(decimal(o.get("transferredT"))).subtract(decimal(o.get("treatedT")))
                .subtract(decimal(o.get("closingT")));
    }

    private static BigDecimal spread(List<Map<String,Object>> meters) {
        if (meters.size() < 2) return null;
        var values = meters.stream().map(o -> decimal(o.get("tonnes"))).toList();
        return Collections.max(values).subtract(Collections.min(values));
    }

    static Map<String,Object> calculate(Map<String,Object> b) {
        BigDecimal theory = null;
        BigDecimal balance = null;
        for (var o : observations(b)) {
            if ("reagent".equals(o.get("kind"))) {
                var part = decimal(o.get("usageKg")).multiply(decimal(o.get("factor"))).movePointLeft(3);
                theory = theory == null ? part : theory.add(part);
            }
            if ("ledger".equals(o.get("kind"))) balance = ledger(o);
        }
        var meters = validMeters(b);
        var gap = difference(b.get("handover"), b.get("received"));
        var pct = gap == null || decimal(b.get("handover")).signum() <= 0 ? null
                : gap.abs().movePointRight(2).divide(decimal(b.get("handover")), 2, RoundingMode.HALF_EVEN);
        return map("model", VERSION, "theoryT", theory, "declaredMinusTheoryT", difference(b.get("amount"), theory),
                "handoverMinusDeclaredT", difference(b.get("handover"), b.get("amount")),
                "gapT", gap, "gapPct", pct, "receivedMinusDisposedT", difference(b.get("received"), b.get("disposed")),
                "meterCount", meters.size(), "spreadT", spread(meters), "balanceT", balance);
    }

    static void evaluate(Change c, Map<String,Object> b, String kind, Map<String,Object> o) {
        boolean inventory = "ledger".equals(kind);
        var meters = validMeters(b);
        BigDecimal delta = inventory ? ledger(o) : spread(meters);
        var rule = c.get("rules", WEIGHT_RULE);
        BigDecimal limit = decimal(rule.get("value"));
        boolean enabled = "启用".equals(rule.get("status"));
        var refs = (inventory ? List.of(o) : meters).stream()
                .map(e -> e.get("source") + "/" + e.get("recordId")).toList();
        o.put("check", map("model", VERSION, "deltaT", delta, "sources", refs, "enabled", enabled,
                "limitT", limit, "rule", rule.get("id"), "version", rule.get("version")));
        if (!enabled || delta == null || delta.abs().compareTo(limit) <= 0 || (!inventory && !meters.contains(o))) return;
        String label = inventory ? "账实偏差" : "多源计量偏差";
        String reason = label + " " + delta.setScale(3, RoundingMode.HALF_UP).toPlainString()
                + " 吨，绝对值超过 " + limit.toPlainString() + " 吨，核对 " + String.join("、", refs);
        AlertWorkflow.alert(c, b, label, reason, "中风险", c.id, c.id + "/" + label, "", true);
    }
}
