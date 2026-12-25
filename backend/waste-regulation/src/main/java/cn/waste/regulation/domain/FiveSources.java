package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.*;

import static cn.waste.regulation.domain.TraceInput.*;
import static cn.waste.regulation.domain.Values.*;

/** Latest usable record per source. GPS and elapsed time never contribute a mass. */
final class FiveSources {
    static final List<String> KINDS = List.of("scale", "level", "flow", "gps", "duration");
    static final Map<String,String> NAMES = Map.of("scale", "称重", "level", "液位差", "flow", "流量",
            "gps", "在途定位", "duration", "作业时长");
    private final BigDecimal coverage;
    private final BigDecimal adjustment;
    private final BigDecimal limitFactor;
    private final Map<String,Map<String,Object>> latest = new HashMap<>();
    private final Map<String,Map<String,Object>> selected = new HashMap<>();
    final List<Map<String,Object>> meters;
    final List<Map<String,Object>> comparisons = new ArrayList<>();
    final boolean calibrated;
    final boolean handoverConflict;
    final boolean conflict;
    final String conclusion;

    FiveSources(Map<String,Object> b) {
        coverage = decimal(b.getOrDefault("traceCoverage", 2));
        adjustment = decimal(b.getOrDefault("traceAdjustment", 1));
        limitFactor = coverage.multiply(adjustment);
        var devices = new LinkedHashMap<String,Map<String,Object>>();
        for (var o : observations(b)) {
            String kind = text(o.get("kind"));
            if (!KINDS.contains(kind)) continue;
            latest.merge(kind, o, FiveSources::newer);
            // A newer bad reading invalidates that device's earlier sample in the same window.
            String key = (METERS.contains(kind) ? "mass" : kind) + "/" + text(o.get("source"));
            devices.merge(key, o, FiveSources::newer);
        }
        for (var o : devices.values()) {
            if ("有效".equals(quality(o))) selected.merge(text(o.get("kind")), o, FiveSources::newer);
        }
        meters = KINDS.stream().filter(METERS::contains).map(selected::get).filter(Objects::nonNull).toList();
        calibrated = meters.size() == 3 && meters.stream().allMatch(o -> o.get("uncertaintyT") != null
                && decimal(o.get("uncertaintyT")).signum() > 0 && !text(o.get("uncertaintyBasis")).isEmpty());
        if (calibrated) {
            for (int i = 0; i < meters.size(); i++) {
                for (int j = i + 1; j < meters.size(); j++) compare(meters.get(i), meters.get(j));
            }
        }
        // The operator's handover entry is not an independent fourth sensor. Flag a discrepancy
        // only when the recorded mass is outside every calibrated meter's expanded interval.
        handoverConflict = calibrated && b.get("handover") != null && meters.stream().allMatch(o ->
                decimal(o.get("tonnes")).subtract(decimal(b.get("handover"))).abs()
                        .compareTo(limitFactor.multiply(decimal(o.get("uncertaintyT")))) > 0);
        conflict = handoverConflict || comparisons.stream().anyMatch(pair -> Boolean.TRUE.equals(pair.get("conflict")));
        conclusion = meters.size() < 3 ? "重量来源不足三类" : !calibrated ? "标准不确定度待标定"
                : handoverConflict ? "三源均与交接登记量不符，需核对交接记录"
                : conflict ? "三源比对冲突，需复核并补证" : "三源比对未超出演示限值";
    }

    private static Map<String,Object> newer(Map<String,Object> old, Map<String,Object> next) {
        return text(old.get("at")).compareTo(text(next.get("at"))) > 0 ? old : next;
    }

    /** Old records without explicit stability/quality fields remain visible, never presumed valid. */
    static String quality(Map<String,Object> o) {
        String kind = text(o.get("kind")), quality = text(o.get("quality"));
        if (!"有效".equals(quality)) return quality.isBlank() ? "设备状态待补" : quality;
        if (!Boolean.TRUE.equals(o.get("online")) || text(o.get("calibratedUntil")).isBlank()) return "设备状态待补";
        if ("gps".equals(kind)) return Boolean.FALSE.equals(o.get("drift")) ? "有效" : "定位漂移待核";
        if (!"scale".equals(kind) && !Boolean.FALSE.equals(o.get("pumpInterrupted"))) return "泵送状态待核";
        if ("duration".equals(kind)) return o.get("minutes") != null ? "有效" : "作业时长待补";
        if (!Boolean.TRUE.equals(o.get("stable"))) return "稳定窗口待核";
        if ("level".equals(kind) && !Boolean.TRUE.equals(o.get("postureOk"))) return "车辆姿态待核";
        return o.get("tonnes") != null ? "有效" : "净重待补";
    }

    // Risk adjustment is a review trigger, separate from the physical measurement uncertainty.
    // Compare exact squares to avoid a rounded square root changing the decision at the boundary.
    private void compare(Map<String,Object> a, Map<String,Object> b) {
        BigDecimal variance = decimal(a.get("uncertaintyT")).pow(2).add(decimal(b.get("uncertaintyT")).pow(2));
        BigDecimal combined = variance.sqrt(MathContext.DECIMAL64);
        BigDecimal diff = decimal(a.get("tonnes")).subtract(decimal(b.get("tonnes"))).abs();
        comparisons.add(map("pair", NAMES.get(a.get("kind")) + " / " + NAMES.get(b.get("kind")),
                "differenceT", diff, "combinedT", combined, "expandedT", coverage.multiply(combined),
                "limitT", limitFactor.multiply(combined),
                "conflict", diff.pow(2).compareTo(variance.multiply(limitFactor.pow(2))) > 0));
    }

    boolean valid(String kind) { return selected.containsKey(kind); }

    boolean selected(Map<String,Object> o) { return selected.get(o.get("kind")) == o; }

    Map<String,Object> reading(String kind) { return selected.getOrDefault(kind, latest.get(kind)); }

    Map<String,Object> latest(String kind) { return latest.get(kind); }

    int count() { return selected.size(); }

    List<Map<String,Object>> details() {
        var rows = new ArrayList<Map<String,Object>>();
        for (String kind : KINDS) {
            var o = reading(kind);
            String status = o == null ? "缺测" : quality(o);
            if (!valid(kind) && "有效".equals(status)) status = "同设备已计入其他来源";
            rows.add(map("kind", kind, "name", NAMES.get(kind), "valid", valid(kind), "quality", status,
                    "reading", o, "usage", METERS.contains(kind) ? "重量比对" : "辅助证据"));
        }
        return rows;
    }

    Map<String,Object> report() {
        return map("sources", details(), "calibrated", calibrated, "comparisons", comparisons,
                "conflict", conflict, "handoverConflict", handoverConflict,
                "conclusion", conclusion, "coverageFactor", coverage, "adjustment", adjustment);
    }
}
