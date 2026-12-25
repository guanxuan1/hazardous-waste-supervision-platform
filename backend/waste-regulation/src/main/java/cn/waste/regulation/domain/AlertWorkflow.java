package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Map;

import static cn.waste.regulation.domain.Values.*;

/** A completed disposal and a closed investigation are independent business facts. */
public final class AlertWorkflow {
    private static final String WEIGHT = "计量偏差";
    private static final String CLOSED = "已办结";

    private AlertWorkflow() {}

    public static void apply(Change c, Map<String, Object> row) {
        if ("save".equals(c.action)) {
            require(row == null && c.id.isEmpty(), "已有业务记录请使用对应的办理功能");
            c.allow("核查员");
            register(c);
            return;
        }
        require(row != null, "不支持该操作");
        String status = text(row.get("status"));
        String event;
        String next;
        String detail = "";
        switch (c.action) {
            case "reopen" -> {
                c.allow("复核员");
                require(CLOSED.equals(status),"仅已办结工单可重新核查",409);
                event = "重新核查";
                next = "待核查";
                row.remove("reviewedBy");
                row.remove("reviewedAt");
                row.remove("conclusion");
            }
            case "inspect" -> {
                c.allow("核查员");
                require("待核查".equals(status) || "待补证".equals(status), "当前状态不能执行此操作", 409);
                event = "提交核查";
                next = "复核中";
            }
            case "return", "close" -> {
                c.allow("复核员");
                require("复核中".equals(status), "当前状态不能执行此操作", 409);
                require(!c.account.equals(row.get("inspectedBy")),"核查人与复核人须为不同账号",403);
                boolean close = "close".equals(c.action);
                event = close ? "复核办结" : "退回补证";
                next = close ? CLOSED : "待补证";
            }
            default -> throw new RuleViolation(400, "不支持该操作");
        }
        mandatory(c.note, "办理意见");
        if ("inspect".equals(c.action)) {
            detail = mandatory(c.fields.get("owner"), "核查人员");
            row.put("owner", detail);
            row.put("inspectedBy",c.account);
        } else if (CLOSED.equals(next) && WEIGHT.equals(row.get("type"))) {
            detail = receiptEvidence(c, row);
        }
        if (CLOSED.equals(next)) row.putAll(map("reviewedBy",c.account,"reviewedAt",c.now,"conclusion",c.note));
        row.put("status", next);
        c.event(row, event, detail.isEmpty() ? c.note : detail + " · " + c.note);
    }

    private static void register(Change c) {
        String batchId = text(c.fields.get("batch"));
        String company = text(c.fields.get("company"));
        if (!batchId.isEmpty()) {
            var batch = c.get("batches", batchId);
            if (company.isEmpty()) {
                company = text(batch.get("company"));
            }
            require(company.equals(batch.get("company")), "批次不属于所选企业");
        }
        var org = c.get("companies", mandatory(company, "关联企业"), "name");
        String kind = mandatory(c.fields.get("type"), "预警类型");
        require(!batchId.isEmpty() || !WEIGHT.equals(kind), "请从对应批次登记计量偏差");
        String level = text(c.fields.get("level"));
        alert(c, org, kind, mandatory(c.fields.get("reason"), "预警原因"),
                level.isEmpty() ? "中风险" : level, batchId, "", text(c.fields.get("owner")), false);
    }

    /** Deduplicate active alarms for one physical source, preserving the original investigation status. */
    public static void alert(Change c, Map<String, Object> link, String kind, String reason, String level,
                             String batch, String source, String owner, boolean auto) {
        if (!source.isEmpty()) {
            for (var existing : c.rows("alerts")) {
                if (source.equals(existing.get("source")) && kind.equals(existing.get("type"))
                        && !CLOSED.equals(existing.get("status"))) {
                    if (!reason.equals(existing.get("reason"))) {
                        existing.put("reason", reason);
                        c.touch("alerts", existing);
                        c.event(existing, "预警更新", reason, "系统");
                    }
                    return;
                }
            }
        }
        var row = c.add("alerts", map("name", kind, "type", kind, "level", level, "owner", owner,
                "reason", reason, "source", source, "company", link.getOrDefault("company", link.get("name")),
                "zone", link.get("zone"), "batch", batch, "status", "待核查", "events", new ArrayList<>()));
        c.event(row, "生成预警", reason, auto ? "系统" : c.role);
    }

    static void compare(Change c, Map<String, Object> batch, boolean corrected) {
        BigDecimal handover = decimal(batch.get("handover"));
        BigDecimal received = decimal(batch.get("received"));
        require(handover.signum() > 0, "缺少有效交接量，无法计算偏差");
        BigDecimal gap = handover.subtract(received).abs();
        BigDecimal percent = gap.movePointRight(2).divide(handover, 2, RoundingMode.HALF_EVEN);
        String reason = "交接量 " + measure(handover) + " 吨，签收量 " + measure(received)
                      + " 吨，偏差率 " + percent.toPlainString() + "%";
        String id = text(batch.get("id"));
        // Corrected weights invalidate previous review evidence even if a rule has since been disabled.
        if (corrected && requireFreshEvidence(c, id, reason)) {
            return;
        }
        var rule = c.get("rules", WEIGHT_RULE);
        if ("启用".equals(rule.get("status")) && gap.compareTo(decimal(rule.get("value"))) > 0) {
            alert(c, batch, WEIGHT, reason, RegulationPolicy.grade(batch), id, "", "", true);
        }
    }

    private static boolean requireFreshEvidence(Change c, String id, String reason) {
        boolean found = false;
        for (var row : c.rows("alerts")) {
            if (id.equals(row.get("batch")) && WEIGHT.equals(row.get("type")) && !CLOSED.equals(row.get("status"))) {
                row.put("status", "待补证");
                row.put("reason", reason);
                c.touch("alerts", row);
                c.event(row, "更正后重新核查", reason + " · 请补交当前计量对应的处置回执", "系统");
                found = true;
            }
        }
        return found;
    }

    private static String receiptEvidence(Change c, Map<String, Object> alert) {
        String id = text(alert.get("batch"));
        require(!id.isEmpty(), "计量偏差必须关联批次");
        var batch = c.get("batches", id);
        String receipt = text(batch.get("receipt"));
        require("已处置".equals(batch.get("status")) && !receipt.isEmpty()
                && batch.get("disposed") != null && batch.get("received") != null
                && decimal(batch.get("disposed")).compareTo(decimal(batch.get("received"))) == 0,
                "尚无当前计量对应的有效处置回执，请先核对处置记录");
        return "复核依据 " + receipt + " · 签收 " + measure(batch.get("received")) + " 吨";
    }
}
