package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Map;

import static cn.waste.regulation.domain.Values.*;

/** A completed disposal and a closed investigation are independent business facts. */
public final class AlertWorkflow {
    private static final String WEIGHT = "计量偏差";
    private static final String CLOSED = "已办结";

    private AlertWorkflow() {}

    private static Map<String,Object> source(Change c, Map<String,Object> row) {
        String id = text(row.get("source"));
        if (id.isEmpty()) return null;
        return c.rows("dossiers").stream().filter(d -> id.equals(d.get("id")) && WaterRecords.isWater(d))
                .findFirst().orElse(null);
    }

    private static void office(Change c, Map<String,Object> row, String role) {
        if ("审批员".equals(c.role) && c.actor.dongguanReviewer() && source(c,row)!=null) return;
        c.allow(role);
    }

    public static void apply(Change c, Map<String, Object> row) {
        if ("save".equals(c.action)) {
            require(row == null && c.id.isEmpty(), "已有业务记录请使用对应的办理功能");
            office(c,c.fields,"核查员");
            register(c);
            return;
        }
        require(row != null, "不支持该操作");
        require(!"产业中心".equals(row.get("handling")), "请先由产业中心核实或转环境局核查",403);
        String status = text(row.get("status"));
        switch (c.action) {
            case "reopen" -> {
                office(c,row,"复核员");
                require(CLOSED.equals(status), "仅已办结工单可重新核查", 409);
                mandatory(c.note, "新证据及重开依据");
                reopen(row);
                c.event(row, "重新核查", c.note);
            }
            case "beginInspection" -> {
                office(c,row,"核查员");
                require("待核查".equals(status) && source(c,row)!=null, "仅新工单需要开始核查",409);
                row.put("status","核查中");
                row.put("owner",c.actor.name());
                c.event(row,"开始核查",c.actor.name());
            }
            case "inspect" -> {
                office(c,row,"核查员");
                var source=source(c,row);
                require("待核查".equals(status) || "核查中".equals(status) || "待补证".equals(status) &&
                        (source==null || Boolean.TRUE.equals(row.get("referralPending"))), "当前状态不能执行此操作", 409);
                if (source!=null) WaterMaterials.requireCaseReview(row,source);
                String owner = c.actor.name();
                mandatory(c.note, "核查记录");
                row.put("owner", owner);
                row.put("inspectedBy", c.account);
                row.put("status", "复核中");
                c.event(row, "提交核查", owner + " · " + c.note);
            }
            case "return", "close", "refer" -> review(c, row, status);
            case "explain", "appeal" -> statement(c, row, status);
            default -> throw new RuleViolation(400, "不支持该操作");
        }
    }

    private static void reopen(Map<String,Object> row) {
        row.put("status", "待核查");
        row.remove("reviewedBy");
        row.remove("reviewedAt");
        row.remove("conclusion");
    }

    private static void review(Change c, Map<String,Object> row, String status) {
        office(c,row,"复核员");
        require("复核中".equals(status), "请先提交核查记录", 409);
        require(!c.account.equals(row.get("inspectedBy")), "核查人与复核人须为不同账号", 403);
        String basis = mandatory(c.fields.get("basis"), "复核依据");
        String conclusion = mandatory(c.fields.get("conclusion"), "复核结论");
        boolean closing = "close".equals(c.action), referring = "refer".equals(c.action);
        boolean pending = Boolean.TRUE.equals(row.get("referralPending"));
        boolean eligible = "账实偏差".equals(row.get("type"))
                && row.get("evidencePack") instanceof Map<?,?> pack
                && Boolean.TRUE.equals(pack.get("referralEligible"));
        String event = closing ? "复核办结" : referring ? "移送登记（模拟）" : "退回补证";
        // The server, not the form, identifies the reviewer and binds the decision to this snapshot.
        String reviewer = text(c.get("users", c.account, "account").get("name"));
        var review = map("action", event, "account", c.account, "reviewer", reviewer, "role", c.role, "time", c.now,
                "basis", basis, "conclusion", conclusion, "batch", row.get("batch"),
                "snapshotVersion", c.snapshot().version(), "evidencePack", row.get("evidencePack"),
                "statementCount", history(row, "statements").size());
        String detail = "依据 " + basis + " · 结论 " + conclusion;
        if (closing && WEIGHT.equals(row.get("type"))) {
            String receipt = receiptEvidence(c, row);
            review.put("receipt", receipt);
            detail += " · " + receipt;
        }
        if (referring) {
            require(eligible && !pending, "当前工单不满足移送条件或已登记移送", 409);
            require("无合理解释".equals(c.fields.get("assessment")), "请人工确认未获合理解释");
            String reason = mandatory(c.fields.get("explanationReview"), "说明核实情况及未采纳原因");
            review.put("assessment", "无合理解释");
            review.put("explanationReview", reason);
            detail += " · 无合理解释，核实情况 " + reason;
            row.put("referralPending", true);
        } else if (closing && (eligible || pending)) {
            String feedback = mandatory(c.fields.get("explanationReview"), pending ? "移送反馈" : "偏离解释及采纳依据");
            review.put("explanationReview", feedback);
            detail += (pending ? " · 移送反馈 " : " · 采纳依据 ") + feedback;
            row.put("referralPending", false);
        }
        if ("return".equals(c.action) && source(c,row)!=null) {
            var record=source(c,row);
            String assigned=text(c.fields.get("supplementRole"));
            if (assigned.isEmpty()) assigned="企业经办人";
            require("企业经办人".equals(assigned) || "处置员".equals(assigned) && !text(record.get("destination")).isEmpty()
                    || "管理员".equals(assigned) && "pickup".equals(record.get("kind")), "指定的责任方与来源单据不匹配");
            row.putAll(map("supplementRole",assigned,"supplementRequest",conclusion));
            review.put("supplementRole",assigned);
        }
        // A simulated referral stays open until an inspector has filed feedback and a reviewer closes it.
        if (closing) row.putAll(map("reviewedBy", c.account, "reviewedAt", c.now, "conclusion", conclusion));
        row.put("status", closing ? CLOSED : "待补证");
        history(row, "reviews").add(review);
        c.event(row, event, detail);
    }

    static boolean maySupplement(Change c,Map<String,Object> row) {
        var record=source(c,row);
        if (record==null || !"待补证".equals(row.get("status")) || !"explain".equals(c.action)) return false;
        return switch (text(row.getOrDefault("supplementRole","企业经办人"))) {
            case "管理员" -> TransportFeedback.manages(c.actor);
            case "处置员" -> "处置员".equals(c.role) && c.actor.company().equals(record.get("destination"));
            case "企业经办人" -> "企业经办人".equals(c.role) && c.actor.company().equals(record.get("company"));
            default -> false;
        };
    }

    private static void statement(Change c, Map<String,Object> row, String status) {
        boolean appeal = "appeal".equals(c.action);
        if (!appeal && "待补证".equals(status) && source(c,row)!=null) {
            require(maySupplement(c,row),"仅指定责任方可以补证",403);
            require(!text(c.fields.get("fileId")).isEmpty() || !text(c.fields.get("dataURL")).isEmpty(),"请引用合格原件或上传补证材料");
        } else c.allow("企业经办人");
        if (appeal) {
            require(CLOSED.equals(status) || Boolean.TRUE.equals(row.get("referralPending")),
                    "办结或登记移送后可申诉，办理中请补充说明", 409);
            int count = history(row, "reviews").size();
            require(history(row, "statements").stream().noneMatch(s -> "申诉".equals(s.get("kind"))
                    && count == decimal(s.get("reviewCount")).intValue()), "本次结论已申诉，请等待重新核查", 409);
        } else {
            require(!CLOSED.equals(status), "工单已办结，可提交申诉", 409);
        }
        var source=source(c,row);
        String kind = appeal ? "申诉" : (source!=null && "待补证".equals(status) ? "补证" : "说明");
        String reason = mandatory(c.note, kind + "内容及依据");
        var statement=map("kind", kind, "account", c.account, "role", c.role, "time", c.now,
                "note", reason, "reviewCount", history(row, "reviews").size());
        if (!text(c.fields.get("fileId")).isEmpty() || !text(c.fields.get("dataURL")).isEmpty()) {
            require(source!=null && source.get("company").equals(row.get("company")),"须关联本企业的原业务",403);
            WaterMaterials.caseEvidence(c,source,row,statement);
        }
        history(row,"statements").add(statement);
        // New information must go through investigation before the reviewer can act on it.
        if (appeal) reopen(row);
        if (source!=null && (appeal || "复核中".equals(status) || "待补证".equals(status))) {
            row.put("status","核查中");
            row.remove("inspectedBy");
            row.remove("supplementRole");
            row.remove("supplementRequest");
        } else if ("复核中".equals(status)) row.put("status", "待补证");
        c.event(row, appeal ? "企业申诉，重新核查" : "补证".equals(kind) ? c.role+"提交补证" : "企业补充说明", reason);
    }

    private static void register(Change c) {
        String batchId = text(c.fields.get("batch"));
        String company = text(c.fields.get("company"));
        String source = text(c.fields.get("source"));
        if (!source.isEmpty()) {
            var dossier = c.get("dossiers", source);
            require(batchId.isEmpty() && WaterRecords.isWater(dossier) && company.equals(dossier.get("company")),
                    "请核对废水单据与关联企业");
        }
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
        String reason = mandatory(c.fields.get("reason"), "预警原因");
        if (!source.isEmpty()) require(c.rows("alerts").stream().noneMatch(r ->
                source.equals(r.get("source")) && kind.equals(r.get("type"))),
                "此项线索已有核查工单，请查看原工单", 409);
        var issue = alert(c, org, kind, reason, level.isEmpty() ? "中风险" : level, batchId,
                source, text(c.fields.get("owner")), false);
        var pack = map("batch", batchId, "at", c.now, "snapshotVersion", c.snapshot().version(),
                "rule", "人工登记", "conclusion", reason, "referralEligible", false);
        if (!batchId.isEmpty()) {
            var batch = c.get("batches", batchId);
            pack.putAll(map("amountT", batch.get("amount"), "handoverT", batch.get("handover"),
                    "receivedT", batch.get("received"), "code", batch.get("code")));
            if ("anomalies".equals(c.fields.get("origin"))) nearestSamples(c, batch, pack);
        }
        issue.put("evidencePack", pack);
    }

    // Match the anomaly screen, recomputing the nearest signed historical batches on the server.
    // Never trust a client-supplied list of sample IDs, scores or decisions.
    private static void nearestSamples(Change c, Map<String,Object> batch, Map<String,Object> pack) {
        var amount = decimal(batch.get("amount"));
        var peers = c.rows("batches").stream()
                .filter(b -> !AccessPolicy.isBranch(c.actor) || c.actor.covers(b.get("zone")))
                .filter(b -> b.get("received") != null && batch.get("code").equals(b.get("code"))
                        && text(b.get("date")).compareTo(text(batch.get("date"))) < 0)
                .map(b -> map("id", b.get("id"), "date", b.get("date"), "amountT", b.get("amount"),
                        "distanceT", decimal(b.get("amount")).subtract(amount).abs()))
                .sorted(Comparator.comparing((Map<String,Object> b) -> decimal(b.get("distanceT")))
                        .thenComparing(b -> text(b.get("id")))).toList();
        boolean adequate = peers.size() >= 3 && amount.signum() > 0;
        BigDecimal third = adequate ? decimal(peers.get(2).get("distanceT")) : null;
        String signal = !adequate ? "样本不足或申报量非正，暂不判定"
                : third.movePointRight(2).compareTo(amount.multiply(BigDecimal.valueOf(35))) > 0
                    ? "申报量异常线索" : "未超过近邻提示阈值";
        pack.putAll(map("model", "knn-1.0-demo", "rule", "同代码历史签收批次近邻", "version", "1.0",
                "k", 3, "thresholdPct", 35, "sampleSize", peers.size(), "samples", peers.stream().limit(3).toList(),
                "scorePct", adequate ? third.movePointRight(2).divide(amount, 6, RoundingMode.HALF_UP) : null,
                "grade", signal));
    }

    /** Deduplicate active alarms for one physical source, preserving the original investigation status. */
    public static Map<String,Object> alert(Change c, Map<String, Object> link, String kind, String reason,
                                         String level, String batch, String source, String owner, boolean auto) {
        if (!source.isEmpty()) {
            for (var existing : c.rows("alerts")) {
                if (source.equals(existing.get("source")) && kind.equals(existing.get("type"))
                        && !CLOSED.equals(existing.get("status"))) {
                    if (!reason.equals(existing.get("reason"))) {
                        existing.put("reason", reason);
                        c.touch("alerts", existing);
                        c.event(existing, "预警更新", reason, "系统");
                    }
                    return existing;
                }
            }
        }
        var row = c.add("alerts", map("name", kind, "type", kind, "level", level, "owner", owner,
                "reason", reason, "source", source, "company", link.getOrDefault("company", link.get("name")),
                "zone", link.get("zone"), "batch", batch, "status", "待核查", "events", new ArrayList<>()));
        c.event(row, "生成预警", reason, auto ? "系统" : c.role);
        return row;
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
        var rule = c.get("rules", WEIGHT_RULE);
        boolean enabled = RuleGovernance.enabled(rule);
        var pack = map("batch", id, "at", c.now, "snapshotVersion", c.snapshot().version(),
                "rule", rule.get("id"), "version", rule.get("version"), "enabled", enabled,
                "limitT", rule.get("value"), "deltaT", handover.subtract(received), "handoverT", handover,
                "receivedT", received, "conclusion", reason, "referralEligible", false);
        // Corrected weights invalidate previous review evidence even if a rule has since been disabled.
        if (corrected && requireFreshEvidence(c, id, reason, pack)) {
            return;
        }
        if (enabled && gap.compareTo(decimal(rule.get("value"))) > 0) {
            alert(c, batch, WEIGHT, reason, RegulationPolicy.grade(batch), id, "", "", true).put("evidencePack", pack);
        }
    }

    private static boolean requireFreshEvidence(Change c, String id, String reason, Map<String,Object> pack) {
        boolean found = false;
        for (var row : c.rows("alerts")) {
            if (id.equals(row.get("batch")) && WEIGHT.equals(row.get("type")) && !CLOSED.equals(row.get("status"))) {
                row.put("status", "待补证");
                row.put("reason", reason);
                if (row.get("evidencePack") != null) history(row, "evidenceHistory").add(lastPack(row));
                row.put("evidencePack", pack);
                c.touch("alerts", row);
                c.event(row, "更正后重新核查", reason + " · 请补交当前计量对应的处置回执", "系统");
                found = true;
            }
        }
        return found;
    }

    @SuppressWarnings("unchecked")
    private static Map<String,Object> lastPack(Map<String,Object> row) {
        return (Map<String,Object>) row.get("evidencePack");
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
