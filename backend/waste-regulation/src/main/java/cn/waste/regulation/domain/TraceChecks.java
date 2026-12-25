package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

import static cn.waste.regulation.domain.TraceInput.*;
import static cn.waste.regulation.domain.Values.*;

/** Null means no comparable evidence. All differences are in tonnes. */
final class TraceChecks {
    static final String VERSION = "trace-2.1-demo";
    private TraceChecks() {}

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

    static Map<String,Object> calculate(Map<String,Object> b, FiveSources evidence) {
        BigDecimal theory = null;
        BigDecimal balance = null;
        for (var o : observations(b)) {
            if ("reagent".equals(o.get("kind"))) {
                var part = decimal(o.get("usageKg")).multiply(decimal(o.get("factor"))).movePointLeft(3);
                theory = theory == null ? part : theory.add(part);
            }
            if ("ledger".equals(o.get("kind"))) balance = ledger(o);
        }
        var meters = evidence.meters;
        var gap = difference(b.get("handover"), b.get("received"));
        var pct = gap == null || decimal(b.get("handover")).signum() <= 0 ? null
                : gap.abs().movePointRight(2).divide(decimal(b.get("handover")), 2, RoundingMode.HALF_EVEN);
        return map("model", VERSION, "theoryT", theory, "declaredMinusTheoryT", difference(b.get("amount"), theory),
                "handoverMinusDeclaredT", difference(b.get("handover"), b.get("amount")),
                "gapT", gap, "gapPct", pct, "receivedMinusDisposedT", difference(b.get("received"), b.get("disposed")),
                "meterCount", meters.size(), "spreadT", spread(meters), "balanceT", balance,
                "fiveSources", evidence.report(), "intensity", IntensityCheck.range(b));
    }

    static void evaluate(Change c, Map<String,Object> b, String kind, Map<String,Object> o) {
        boolean ledger = "ledger".equals(kind);
        var check = ledger ? ReviewThreshold.inventory(c, b, o) : meters(c, b, o, kind);
        o.put("check", check);
        if (!Boolean.TRUE.equals(check.get("participates"))) return;
        String label = ledger ? "账实偏差" : "多源计量偏差";
        String source = c.id + "/" + label;
        String reason = text(check.get("conclusion"));
        boolean high = Boolean.TRUE.equals(check.get("referralEligible"));
        String level = high ? "高风险" : RegulationPolicy.grade(b);
        // A correction cannot silently close an existing investigation or reuse its previous approval.
        var open = c.rows("alerts").stream().filter(a -> source.equals(a.get("source"))
                && !"已办结".equals(a.get("status"))).findFirst();
        if (!Boolean.TRUE.equals(check.get("conflict")) && open.isEmpty()) return;
        var alert = AlertWorkflow.alert(c, b, label, reason, level, c.id, source, "", true);
        if (alert.get("evidencePack") instanceof Map<?,?>) {
            history(alert, "evidenceHistory").add(new LinkedHashMap<>(currentPack(alert)));
            if ("复核中".equals(alert.get("status"))) alert.put("status", "待核查");
        }
        var pack = new LinkedHashMap<>(check);
        if (ledger) pack.put("readings", List.of(reading(o)));
        alert.put("evidencePack", pack);
        alert.put("level", level);
        c.touch("alerts", alert);
        c.event(alert, "留存校验证据", c.id + " · " + check.get("rule") + " / " + check.get("version")
                + " · " + o.get("source") + "/" + o.get("recordId"), "系统");
    }

    @SuppressWarnings("unchecked")
    private static Map<String,Object> currentPack(Map<String,Object> alert) {
        return (Map<String,Object>) alert.get("evidencePack");
    }

    private static Map<String,Object> reading(Map<String,Object> o) {
        var copy = new LinkedHashMap<>(o);
        copy.keySet().removeAll(Set.of("check", "note", "account", "company", "role", "coefficientSnapshot"));
        copy.put("name", FiveSources.NAMES.getOrDefault(text(o.get("kind")), "库存台账"));
        return copy;
    }

    private static Map<String,Object> meters(Change c, Map<String,Object> b, Map<String,Object> o, String kind) {
        var before = new FiveSources(b);
        boolean selected = before.selected(o);
        if (!METERS.contains(kind) || !selected) {
            return map("model", VERSION, "rule", "采集窗口与可信状态", "version", VERSION,
                    "batch", c.id, "at", c.now, "snapshotVersion", c.snapshot().version(),
                    "sources", List.of(o.get("source") + "/" + o.get("recordId")), "participates", false,
                    "trusted", selected, "grade", selected ? "辅助证据" : "不参与",
                    "conclusion", selected ? "只用于核对作业过程" : "有效".equals(o.get("quality"))
                            ? "已有更新记录或同设备重复" : o.get("quality"));
        }
        var snapshot = ReviewThreshold.snapshot(c, b);
        // Only a new, eligible physical reading changes the active comparison parameters.
        b.put("traceCoverage", snapshot.get("coverageFactor"));
        b.put("traceAdjustment", snapshot.get("adjustment"));
        var evidence = new FiveSources(b);
        var meters = evidence.meters;
        var delta = spread(meters);
        var rule = c.get("rules", WEIGHT_RULE);
        var limit = decimal(rule.get("value"));
        boolean enough = meters.size() == 3;
        boolean combined = evidence.calibrated;
        boolean enabled = combined || RuleGovernance.enabled(rule);
        boolean conflict = combined ? evidence.conflict : enough && enabled && delta.compareTo(limit) > 0;
        String conclusion = evidence.conclusion;
        if (enough && !combined && enabled) {
            conclusion += " · 三源极差 " + delta.toPlainString() + " 吨，演示限值 " + limit.toPlainString()
                    + (conflict ? " 吨，需人工复核" : " 吨，仅作试算");
        }
        var readings = new ArrayList<Map<String,Object>>();
        for (var source : evidence.details()) {
            if (source.get("reading") != null) {
                var row = reading(evidence.reading(text(source.get("kind"))));
                row.put("quality", source.get("quality"));
                row.put("valid", source.get("valid"));
                readings.add(row);
            }
        }
        snapshot.putAll(map("deltaT", delta, "sources", readings.stream()
                        .map(r -> r.get("source") + "/" + r.get("recordId")).toList(),
                "enabled", enabled, "participates", true, "trusted", true,
                "conflict", conflict, "limitT", combined ? null : limit, "readings", readings,
                "comparisons", evidence.comparisons, "handoverT", b.get("handover"),
                "handoverConflict", evidence.handoverConflict, "conclusion", conclusion,
                "grade", conflict ? "核查" : combined ? "未超限" : "待补证", "referralEligible", false));
        if (!combined) {
            snapshot.putAll(map("rule", rule.get("id"), "version", rule.get("version"),
                    "parameters", map("value", limit, "unit", "吨"), "adjustment", BigDecimal.ONE));
        } else if (!Boolean.TRUE.equals(snapshot.get("dynamic"))) {
            snapshot.put("rule", "三源独立标准不确定度（演示）");
        }
        return snapshot;
    }
}
