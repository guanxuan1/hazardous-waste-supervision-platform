package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.TraceInput.observations;

/** Only a published coefficient for the selected material can define the theoretical range. */
final class IntensityCheck {
    private IntensityCheck() {}

    static void allocate(Change c, Map<String,Object> b, Map<String,Object> o) {
        var ref = text(c.fields.get("coefficientId"));
        if (ref.isEmpty()) {
            require(c.rows("rules").stream().noneMatch(r -> "产废强度系数".equals(r.get("type"))
                    && RuleGovernance.enabled(r) && o.get("reagent").equals(r.get("reagent"))),
                    "该试剂已有生效系数，请选择符合行业和工艺的参数版本", 409);
            return; // legacy ledger observation only, never a governed model result
        }
        var rule = RuleGovernance.coefficient(c, ref);
        mandatory(c.note, "适用行业、工艺及分摊依据");
        require("kg/kg".equals(rule.get("unit")) && o.get("reagent").equals(rule.get("reagent")),
                "所选试剂品类或计量基准与参数表不一致");
        require(rule.get("industry").equals(text(c.fields.get("industry")))
                && rule.get("process").equals(text(c.fields.get("process"))), "行业或工艺与系数适用条件不符");
        require(text(rule.get("version")).equals(mandatory(c.fields.get("coefficientVersion"), "系数版本")),
                "系数版本已更新，请重新选择", 409);
        String day = text(b.get("date"));
        require(day.compareTo(text(rule.get("validFrom"))) >= 0 && day.compareTo(text(rule.get("validUntil"))) <= 0,
                "批次业务日不在系数有效期内", 409);
        var usage = decimal(o.get("usageKg")).movePointLeft(3);
        o.put("coefficientSnapshot", rule);
        o.put("check", map("model", TraceChecks.VERSION, "at", c.now, "snapshotVersion", c.snapshot().version(),
                "batch", c.id, "amountT", b.get("amount"), "rule", ref, "version", rule.get("version"), "industry", rule.get("industry"),
                "process", rule.get("process"), "confidence", rule.get("confidence"),
                "lowerT", usage.multiply(decimal(rule.get("lower"))), "upperT", usage.multiply(decimal(rule.get("upper"))),
                "lower", rule.get("lower"), "upper", rule.get("upper"), "unit", rule.get("unit"),
                "sources", List.of(o.get("source") + "/" + o.get("recordId"))));
    }

    static Map<String,Object> range(Map<String,Object> b) {
        var low = BigDecimal.ZERO;
        var high = BigDecimal.ZERO;
        int rows = 0, governed = 0;
        for (var o : observations(b)) {
            if (!"reagent".equals(o.get("kind"))) continue;
            rows++;
            if (!(o.get("check") instanceof Map<?,?> check) || check.get("lowerT") == null) continue;
            governed++;
            low = low.add(decimal(check.get("lowerT")));
            high = high.add(decimal(check.get("upperT")));
        }
        boolean ready = rows > 0 && governed == rows;
        var amount = ready ? decimal(b.get("amount")) : BigDecimal.ZERO;
        String conclusion = rows == 0 ? "待分摊试剂" : !ready ? "存在未标定分摊，仅展示台账估算"
                : amount.compareTo(low) < 0 ? "申报低于区间" : amount.compareTo(high) > 0 ? "申报高于区间" : "申报位于区间内";
        return map("rows", rows, "governed", governed, "lowerT", ready ? low : null, "upperT", ready ? high : null,
                "conclusion", conclusion);
    }
}
