package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.TraceInput.observations;

/** Freeze risk inputs at the time of checking, never infer historical thresholds from today's rules. */
final class ReviewThreshold {
    private ReviewThreshold() {}

    static Map<String,Object> snapshot(Change c, Map<String,Object> b) {
        var rule = RuleGovernance.thresholds(c);
        boolean dynamic = !rule.isEmpty();
        var samples = c.rows("batches").stream()
                .filter(x -> Objects.equals(x.get("company"), b.get("company"))
                        && Objects.equals(x.get("site"), b.get("site"))
                        && Objects.equals(x.get("code"), b.get("code"))
                        && text(x.get("date")).compareTo(text(b.get("date"))) < 0)
                .sorted(Comparator.comparing((Map<String,Object> x) -> text(x.get("date")))
                        .thenComparing(x -> text(x.get("id"))).reversed())
                .map(ReviewThreshold::sample).filter(Objects::nonNull).limit(3).toList();
        var risks = c.rows("alerts").stream().filter(a -> b.get("company").equals(a.get("company"))
                && !b.get("id").equals(a.get("batch")) && "高风险".equals(a.get("level"))
                && !"已办结".equals(a.get("status"))).map(a -> a.get("id")).toList();
        boolean rising = samples.size() == 3
                && magnitude(samples.get(0)).compareTo(magnitude(samples.get(1))) > 0
                && magnitude(samples.get(1)).compareTo(magnitude(samples.get(2))) > 0;
        var adjustment = BigDecimal.ONE;
        if (dynamic && !risks.isEmpty()) adjustment = adjustment.multiply(decimal(rule.get("riskFactor")));
        if (dynamic && rising) adjustment = adjustment.multiply(decimal(rule.get("trendFactor")));
        return map("rule", dynamic ? rule.get("id") : "试运行分级", "version", dynamic ? rule.get("version") : TraceChecks.VERSION,
                "model", TraceChecks.VERSION, "at", c.now, "snapshotVersion", c.snapshot().version(),
                "batch", b.get("id"), "parameters", rule, "dynamic", dynamic,
                "warnPct", rule.getOrDefault("warnPct", 10), "reviewPct", rule.getOrDefault("reviewPct", 30),
                "coverageFactor", rule.getOrDefault("coverageFactor", 2), "adjustment", adjustment,
                "historySamples", samples, "riskSources", risks, "highRisk", !risks.isEmpty(),
                "trend", samples.size() < 3 ? "同点同类历史不足三批" : rising ? "连续三批绝对偏离率上升" : "未连续上升");
    }

    private static BigDecimal magnitude(Map<String,Object> item) {
        return decimal(item.get("ratePct")).abs();
    }

    private static Map<String,Object> sample(Map<String,Object> b) {
        for (var o : observations(b).reversed()) {
            if (!"ledger".equals(o.get("kind"))) continue;
            if (!(o.get("check") instanceof Map<?,?> check) || check.get("ratePct") == null) return null;
            return map("batch", b.get("id"), "date", b.get("date"), "source", o.get("source"),
                    "recordId", o.get("recordId"), "ratePct", check.get("ratePct"));
        }
        return null;
    }

    static Map<String,Object> inventory(Change c, Map<String,Object> b, Map<String,Object> o) {
        var result = snapshot(c, b);
        BigDecimal closing = decimal(o.get("closingT"));
        BigDecimal expected = decimal(o.get("openingT")).add(decimal(o.get("generatedT")))
                .subtract(decimal(o.get("transferredT"))).subtract(decimal(o.get("treatedT")));
        BigDecimal delta = expected.subtract(closing);
        boolean comparable = expected.signum() > 0;
        BigDecimal scaled = delta.abs().movePointRight(2);
        BigDecimal rate = comparable ? delta.movePointRight(2).divide(expected, 6, RoundingMode.HALF_UP) : null;
        BigDecimal lower = decimal(result.get("warnPct")), upper = decimal(result.get("reviewPct"));
        // The uncertainty is for the ledger difference as a whole. Do not reuse a truck's sensor error.
        boolean tuned = Boolean.TRUE.equals(result.get("dynamic")) && o.get("ledgerUncertaintyT") != null;
        BigDecimal adjustment = tuned ? decimal(result.get("adjustment")) : BigDecimal.ONE;
        if (tuned) {
            lower = lower.multiply(adjustment);
            upper = upper.multiply(adjustment);
        }
        BigDecimal margin = tuned ? decimal(o.get("ledgerUncertaintyT")).multiply(decimal(result.get("coverageFactor")))
                : BigDecimal.ZERO;
        // Decide before rounding the displayed rate. A zero or negative denominator never qualifies for referral.
        boolean abnormalBase = !comparable && delta.signum() != 0;
        boolean review = comparable && scaled.compareTo(expected.multiply(lower)) > 0;
        boolean explain = comparable && scaled.compareTo(expected.multiply(upper)) > 0;
        boolean uncertain = tuned && delta.abs().compareTo(margin) <= 0;
        boolean referral = explain && !uncertain && scaled.compareTo(expected.multiply(BigDecimal.valueOf(30))) > 0;
        String grade = delta.signum() == 0 ? "账实一致" : abnormalBase ? "基数异常，需核查"
                : explain && !uncertain ? "待说明" : review ? "核查" : "提示";
        String reason = "账面应结 " + measure(expected) + " 吨，实存 " + measure(closing) + " 吨，"
                + (rate == null ? "基数非正，未计算偏离率" : "偏离率 " + rate.stripTrailingZeros().toPlainString() + "%")
                + " · " + grade + (uncertain && review ? " · 未超过扩展不确定度，仅作人工核对" : "");
        result.putAll(map("grade", grade, "ratePct", rate, "expectedT", expected, "closingT", closing,
                "deltaT", delta, "lowerPct", lower, "upperPct", upper, "marginT", tuned ? margin : null,
                "tuned", tuned, "adjustment", adjustment, "conflict", review || abnormalBase, "participates", true, "enabled", true,
                "referralEligible", referral, "conclusion", reason, "sources", List.of(o.get("source") + "/" + o.get("recordId"))));
        return result;
    }
}
