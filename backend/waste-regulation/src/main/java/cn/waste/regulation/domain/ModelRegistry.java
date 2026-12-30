package cn.waste.regulation.domain;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static cn.waste.regulation.domain.Values.*;

/** Versioned documentation. Registration or retirement never switches an executable model. */
final class ModelRegistry {
    private ModelRegistry() {}

    private static final List<String> REQUIRED = List.of(
            "name", "type", "version", "purpose", "input", "output", "trainingData", "validationData",
            "performance", "boundary", "prohibited", "monitoring", "exitCriteria");

    static void apply(Change c, Map<String, Object> row) {
        switch (c.action) {
            case "registerModel" -> register(c, row);
            case "reviewModel" -> review(c, row);
            case "retireModel" -> retire(c, row);
            default -> throw new RuleViolation(400, "模型卡只能登记新版本、复核或退役，禁止直接改写或删除");
        }
    }

    private static void register(Change c, Map<String, Object> previous) {
        c.allow("运维员");
        var card = map("events", new ArrayList<>(), "status", "待复核", "submittedBy", c.account,
                "submittedAt", c.now, "previousId", c.id);
        for (var field : REQUIRED) {
            String value = mandatory(c.fields.get(field), "模型卡全部字段");
            boolean identifier = field.equals("name") || field.equals("version") || field.equals("type");
            require(value.length() <= (identifier ? 80 : 1000), "模型名称、类型和版本限 80 字，其余各项限 1000 字");
            card.put(field, value);
        }
        if ("D-1".equals(c.fields.get("scope")) || previous!=null && "D-1".equals(previous.get("scope")))
            card.put("scope","D-1");
        String name = text(card.get("name"));
        String version = text(card.get("version"));
        if (previous != null) {
            require(name.equals(previous.get("name")), "修订时须保持原模型名称");
            require(!"待复核".equals(previous.get("status")), "请先完成该版本复核", 409);
            card.put("zone", previous.get("zone"));
        }
        require(c.rows("models").stream().noneMatch(r -> name.equals(r.get("name"))
                && version.equals(r.get("version"))), "模型名称与版本已登记，请递增版本", 409);
        var added = c.add("models", card);
        c.event(added, "提交模型卡", name + " · " + version + (previous == null ? "" : " · 修订自 " + c.id));
    }

    private static void review(Change c, Map<String, Object> row) {
        c.allow("复核员");
        require(row != null && "待复核".equals(row.get("status")) && row.containsKey("submittedBy"),
                "只能复核待复核的新版本", 409);
        require(!c.account.equals(row.get("submittedBy")), "提交人不能复核本人提交的模型卡", 403);
        String decision = mandatory(c.fields.get("conclusion"), "复核结论");
        require(List.of("通过", "退回").contains(decision), "请选择通过或退回");
        String basis = mandatory(c.fields.get("reviewBasis"), "复核依据");
        row.putAll(map("reviewer", c.account, "reviewedAt", c.now, "reviewBasis", basis,
                "conclusion", decision, "status", "通过".equals(decision) ? "已复核" : "已退回"));
        c.event(row, "复核模型卡", row.get("version") + " · " + decision + " · " + basis);
    }

    private static void retire(Change c, Map<String, Object> row) {
        c.allow("运维员");
        require(row != null && "已复核".equals(row.get("status")), "仅已复核的模型卡可退役", 409);
        String reason = mandatory(c.note, "退役依据");
        row.putAll(map("retiredBy", c.account, "retiredAt", c.now, "retirementBasis", reason, "status", "已退役"));
        c.event(row, "退役模型卡", row.get("version") + " · " + reason);
    }
}
