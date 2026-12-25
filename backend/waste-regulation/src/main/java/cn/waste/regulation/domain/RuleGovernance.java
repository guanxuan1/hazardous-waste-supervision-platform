package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** A pending revision never changes the top-level fields used by live checks. */
final class RuleGovernance {
    private static final String COEFF = "产废强度系数", LIMIT = "动态偏离阈值";
    private static final Set<String> INTERNAL = Set.of("pending", "versions", "events", "flowState");
    private RuleGovernance() {}

    static Map<String,Object> coefficient(Change c, String ruleId) {
        var row = c.get("rules", mandatory(ruleId, "系数规则编号"));
        require(active(row, COEFF), "该产废系数未发布、已停用或不在有效期内", 409);
        return snapshot(row);
    }

    static Map<String,Object> thresholds(Change c) {
        return c.rows("rules").stream().filter(r -> active(r, LIMIT))
                .findFirst().map(RuleGovernance::snapshot).orElse(Map.of());
    }

    static boolean enabled(Map<String,Object> row) {
        return "启用".equals(row.get("status")) &&
                (!row.containsKey("releaseState") || "已发布".equals(row.get("releaseState")) && inEffect(row));
    }

    private static boolean active(Map<String,Object> row, String type) {
        return type.equals(row.get("type")) && "已发布".equals(row.get("releaseState")) && enabled(row);
    }

    private static boolean inEffect(Map<String,Object> revision) {
        return TODAY.compareTo(text(revision.get("validFrom"))) >= 0
                && TODAY.compareTo(text(revision.get("validUntil"))) <= 0;
    }

    private static Map<String,Object> snapshot(Map<String,Object> row) {
        var copy = new LinkedHashMap<>(row);
        INTERNAL.forEach(copy::remove);
        return copy;
    }

    @SuppressWarnings("unchecked")
    static void apply(Change c, Map<String,Object> row) {
        if (row != null && (row.containsKey("policy") || "监管对象规则".equals(row.get("type")))) {
            c.allow("运维员");
            throw new RuleViolation(409, "已发布矩阵不可覆盖或删除，请发布新版本");
        }
        if ("propose".equals(c.action) || "rollback".equals(c.action)) {
            propose(c, row);
            return;
        }
        require(!Set.of("save", "delete").contains(c.action), "规则仅可提请变更或回滚，禁止直接改写和删除", 403);
        require(row != null && row.get("pending") instanceof Map, "没有待办理的规则版本", 409);
        var pending = (Map<String,Object>)row.get("pending");
        String stage = text(row.get("flowState"));
        String label;
        switch (c.action) {
            case "withdraw" -> {
                c.allow("运维员");
                archiveRejected(row, pending);
                label = "撤回候选版本";
            }
            case "approve", "reject" -> {
                c.allow("审批员");
                require("待审批".equals(stage), "只能审批待审版本", 409);
                require(!c.account.equals(pending.get("submittedBy")), "提交人不能审批自己的版本", 403);
                pending.putAll(map("reviewer", c.account, "reviewedAt", c.now, "reviewNote", mandatory(c.note, "评审意见")));
                if ("reject".equals(c.action)) {
                    archiveRejected(row, pending);
                    label = "退回规则";
                } else {
                    row.put("flowState", "待灰度");
                    label = "批准规则";
                }
            }
            case "pilot" -> {
                c.allow("运维员");
                require("待灰度".equals(stage), "请先通过审批", 409);
                pending.putAll(map("pilotBy", c.account, "pilotAt", c.now, "pilot", trial(c, pending)));
                row.put("flowState", "待评估");
                label = "灰度试算";
            }
            case "evaluate" -> {
                c.allow("复核员");
                require("待评估".equals(stage), "请先完成灰度试算", 409);
                String verdict = mandatory(c.fields.get("verdict"), "评估结果");
                require(Set.of("通过", "不通过").contains(verdict), "评估结果无效");
                pending.putAll(map("evaluator", c.account, "evaluatedAt", c.now,
                        "evaluation", mandatory(c.note, "评估依据"), "verdict", verdict));
                if ("通过".equals(verdict)) row.put("flowState", "待发布");
                else archiveRejected(row, pending);
                label = "规则评估" + verdict;
            }
            case "publish" -> {
                c.allow("运维员");
                require("待发布".equals(stage) && "通过".equals(pending.get("verdict")), "须完成审批、灰度和评估", 409);
                publish(c, row, pending);
                label = "规则发布归档";
            }
            default -> throw new RuleViolation(400, "不支持的规则操作");
        }
        audit(c, row, label, pending);
    }

    private static void archiveRejected(Map<String,Object> row, Map<String,Object> pending) {
        pending.put("releaseState", "已退回");
        history(row, "versions").add(pending);
        row.remove("pending");
        row.put("flowState", "已退回");
    }

    private static void audit(Change c, Map<String,Object> row, String action, Map<String,Object> p) {
        String source = text(p.get("rollbackFrom"));
        String change = source.isEmpty() ? "" : " · 回滚自 " + source;
        c.event(row, action, p.get("version") + change + " · " + mandatory(c.note, "办理依据"));
    }

    private static void propose(Change c, Map<String,Object> row) {
        c.allow("运维员");
        require(row == null || !row.containsKey("pending"), "有版本正在办理", 409);
        String version = mandatory(c.fields.get("version"), "新版本号");
        require(version.length() <= 40, "版本号最多 40 个字符");
        if (row != null) {
            require(!version.equals(row.get("version")) && history(row, "versions").stream()
                    .noneMatch(v -> version.equals(v.get("version"))), "版本号已使用，请填写新的版本号", 409);
        }
        boolean rollback = "rollback".equals(c.action);
        var source = c.fields;
        String from = "";
        if (rollback) {
            require(row != null, "请选择需回滚的规则");
            String old = mandatory(c.fields.get("rollbackFrom"), "历史版本");
            require(!old.equals(row.get("version")), "请选择不同于当前版本的历史版本");
            source = history(row, "versions").stream().filter(v -> old.equals(v.get("version"))
                    && "已发布".equals(v.get("releaseState"))).findFirst()
                    .orElseThrow(() -> new RuleViolation(409, "仅已发布的历史版本可以回滚"));
            from = old;
        }
        var next = parameters(c, row, source);
        next.putAll(map("version", version, "validFrom", validDate(c.fields.get("validFrom")),
                "validUntil", validDate(c.fields.get("validUntil")), "report", mandatory(c.fields.get("report"), "关联测试报告"),
                "submittedBy", c.account, "submittedAt", c.now, "changeNote", mandatory(c.note, "变更原因"),
                "rollbackFrom", from, "previousVersion", row == null ? "" : text(row.get("version"))));
        require(text(next.get("validFrom")).compareTo(text(next.get("validUntil"))) <= 0, "失效日期不能早于生效日期");
        require(inEffect(next), "演示发布的有效期须覆盖业务日 " + TODAY);
        if (row == null) {
            row = c.add("rules", map("name", next.get("name"), "type", next.get("type"), "status", "待配置",
                    "version", "", "value", null, "unit", next.get("unit")));
        }
        next.put("id", row.get("id"));
        row.put("pending", next);
        row.put("flowState", "待审批");
        history(row, "events");
        audit(c, row, rollback ? "提请规则回滚" : "提交规则变更", next);
    }

    private static Map<String,Object> parameters(Change c, Map<String,Object> row, Map<String,Object> f) {
        String name = mandatory(f.get("name"), "规则名称");
        c.unique("name", name);
        String type = mandatory(f.get("type"), "适用场景");
        if (row == null) {
            require(Set.of(COEFF, LIMIT, "登记规则").contains(type), "请选择正确的规则类型");
        } else {
            require(name.equals(row.get("name")) && type.equals(row.get("type")), "不能修改规则名称和类型");
        }
        String status = mandatory(f.get("status"), "运行状态");
        require(Set.of("启用", "停用").contains(status), "请选择启用或停用");
        var next = map("name", name, "type", type, "status", status,
                "scope", mandatory(f.get("scope"), "适用对象"), "inputs", mandatory(f.get("inputs"), "输入字段"),
                "logic", mandatory(f.get("logic"), "计算逻辑"), "basis", mandatory(f.get("basis"), "依据来源"));
        if (COEFF.equals(type)) {
            var lower = quantity(f.get("lower"), "系数下限", 0, 100000000);
            var upper = positive(f, "upper", "系数上限", 100000000);
            require(lower.compareTo(upper) <= 0, "系数下限不能超过上限");
            require("kg/kg".equals(f.get("unit")), "请按每千克试剂对应的千克产废量登记");
            next.putAll(map("industry", mandatory(f.get("industry"), "行业"),
                    "process", mandatory(f.get("process"), "工艺或实验类型"),
                    "reagent", mandatory(f.get("reagent"), "试剂品类"), "unit", "kg/kg",
                    "lower", lower, "upper", upper, "value", lower + " – " + upper,
                    "sampleSource", mandatory(f.get("sampleSource"), "样本来源"),
                    "confidence", positive(f, "confidence", "置信水平", 100),
                    "conditions", mandatory(f.get("conditions"), "适用条件")));
        } else if (LIMIT.equals(type)) {
            var warn = positive(f, "warnPct", "提示界限", 100);
            var review = positive(f, "reviewPct", "核查界限", 100);
            require(warn.compareTo(review) < 0, "提示界限必须小于核查界限");
            next.putAll(map("warnPct", warn, "reviewPct", review, "unit", "%", "value", warn + " / " + review,
                    "coverageFactor", positive(f, "coverageFactor", "覆盖因子", 10),
                    "riskFactor", positive(f, "riskFactor", "风险调节系数", 1),
                    "trendFactor", positive(f, "trendFactor", "趋势调节系数", 1)));
        } else {
            boolean level = LEVEL_RULE.equals(c.id);
            String unit = mandatory(f.get("unit"), "单位");
            if (level || WEIGHT_RULE.equals(c.id)) require((level ? "%" : "吨").equals(unit), "内置规则单位不可修改");
            next.putAll(map("unit", unit, "value", quantity(f.get("value"), "阈值", level ? 1 : 0, level ? 100 : 100000000)));
        }
        return next;
    }

    private static BigDecimal positive(Map<String,Object> f, String key, String label, int max) {
        var value = quantity(f.get(key), label, 0, max);
        require(value.signum() > 0, label + "必须大于零");
        return value;
    }

    private static Map<String,Object> trial(Change c, Map<String,Object> p) {
        // Run the candidate on one isolated sample; never update batches or raise alerts here.
        BigDecimal input = quantity(c.fields.get("sample"), "试算输入", 0, 100000000);
        String result;
        if ("停用".equals(p.get("status"))) {
            result = "停用后不触发";
        } else if (COEFF.equals(p.get("type"))) {
            result = input.multiply(decimal(p.get("lower"))) + " – " + input.multiply(decimal(p.get("upper"))) + " kg";
        } else if (LIMIT.equals(p.get("type"))) {
            result = input.signum() == 0 ? "账实一致"
                    : input.compareTo(decimal(p.get("reviewPct"))) > 0 ? "待说明"
                    : input.compareTo(decimal(p.get("warnPct"))) > 0 ? "核查" : "提示";
        } else {
            int cmp = input.compareTo(decimal(p.get("value")));
            result = (LEVEL_RULE.equals(c.id) ? cmp >= 0 : cmp > 0) ? "达到触发条件" : "未触发";
        }
        return map("sample", input, "result", result, "basis", mandatory(c.note, "样例来源及预期"));
    }

    private static void publish(Change c, Map<String,Object> row, Map<String,Object> p) {
        require(inEffect(p), "当前业务日不在规则有效期内", 409);
        if (LIMIT.equals(p.get("type")) && "启用".equals(p.get("status"))) {
            require(c.rows("rules").stream().noneMatch(other -> !other.get("id").equals(c.id)
                    && active(other, LIMIT)), "已有启用的动态偏离阈值，请变更现有规则或先停用", 409);
        }
        var previous = snapshot(row);
        var versions = history(row, "versions");
        // Preserve the original demo threshold and allow a later, fully reviewed rollback.
        if (!text(previous.get("version")).isEmpty() && !previous.containsKey("releaseState")) {
            previous.putAll(map("releaseState", "待配置".equals(previous.get("status")) ? "初始登记" : "已发布",
                    "scope", previous.get("type"), "inputs", previous.get("type"),
                    "logic", LEVEL_RULE.equals(c.id) ? "达到阈值提醒" : "超出阈值提醒", "basis", "初始演示值",
                    "report", "初始版本未登记"));
            versions.add(previous);
        }
        p.putAll(map("publisher", c.account, "publishedAt", c.now, "releaseState", "已发布",
                "publishNote", mandatory(c.note, "发布说明")));
        versions.add(new LinkedHashMap<>(p));
        row.putAll(p);
        row.remove("pending");
        row.put("flowState", "已归档");
        Monitoring.sync(c, row, previous);
    }
}
