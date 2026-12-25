package cn.waste.regulation.domain;

import java.util.List;
import java.util.Map;

import static cn.waste.regulation.domain.Values.*;

/** Archive declarations do not approve a batch or supply an assumed legal rule. */
final class ArchiveProfile {
    private static final String PENDING = "待定性暂存/核查";
    private static final List<String> RULES = List.of("declarationTemplate", "transportRule", "manifestRule",
            "disposalRule", "retentionRule", "exceptionRule", "ruleBasis");

    static void validate(Change c, Map<String,Object> old, Map<String,Object> data) {
        switch (c.key) {
            case "companies" -> {
                c.unique("creditCode", text(data.get("creditCode")));
                date(data, "permitExpiry");
                if (!text(data.get("annualLimit")).isEmpty())
                    quantity(data.get("annualLimit"), "核定年量", 0, 100000000);
            }
            case "wastes" -> {
                String group = choice(data, "objectClass", PENDING, "零散工业废水", "液态危险废物",
                        "实验室废液/科研废水", "排入水体废水");
                if (group.isEmpty()) data.put("objectClass", PENDING);
                else if (!PENDING.equals(group)) mandatory(data.get("classBasis"), "属性判定依据");
                boolean configured = RULES.stream().anyMatch(k -> !text(data.get(k)).isEmpty());
                boolean revised = RULES.stream().anyMatch(k -> !text(data.get(k)).equals(text(old.get(k))))
                        || !text(data.get("objectClass")).equals(text(old.get("objectClass")));
                if (configured) mandatory(data.get("ruleVersion"), "规则版本");
                if (revised && !text(old.get("ruleVersion")).isEmpty()) {
                    require(!mandatory(data.get("ruleVersion"), "新规则版本").equals(old.get("ruleVersion")),
                            "调整分类或规则后请更新规则版本");
                }
            }
            case "sites" -> {
                date(data, "inspectionDate");
                choice(data, "inspectionResult", "正常", "待整改", "待复核");
            }
            case "devices" -> {
                c.unique("serialNumber", text(data.get("serialNumber")));
                choice(data, "sourceType", "液位", "称重", "流量", "GPS轨迹", "作业时长", "其他");
                String review = choice(data, "meterReview", "待核查", "通过", "异常");
                String from = date(data, "calibration");
                String until = date(data, "calibrationExpiry");
                require(until.isEmpty() || (!from.isEmpty() && from.compareTo(until) <= 0),
                        "请填写上次校准日，且不得晚于校准有效期");
                if ("通过".equals(review)) {
                    require(!from.isEmpty() && from.compareTo(TODAY) <= 0 && TODAY.compareTo(until) <= 0,
                            "校准未在有效期内，不能登记核查通过");
                    mandatory(data.get("calibrationNo"), "校准证书编号");
                    String source = mandatory(data.get("sourceType"), "证据来源");
                    if (List.of("液位", "称重", "流量").contains(source)) {
                        mandatory(data.get("measurementError"), "允许误差");
                        mandatory(data.get("uncertainty"), "测量不确定度");
                        mandatory(data.get("stableSeconds"), "稳定读数窗口");
                    }
                }
                if (!text(data.get("stableSeconds")).isEmpty())
                    require(decimal(data.get("stableSeconds")).signum() > 0, "稳定读数窗口须大于零");
            }
            case "contracts" -> {
                date(data, "qualificationExpiry");
                String start = date(data, "effectiveDate");
                if (!start.isEmpty()) require(start.compareTo(text(data.get("expiry"))) <= 0,
                        "生效日不得晚于合同到期日");
                for (String code : splitCodes(text(data.get("coveredCodes"))))
                    if (!code.isEmpty()) require(c.rows("wastes").stream().anyMatch(w -> code.equals(w.get("code"))),
                            "合同覆盖的品类代码未登记：" + code);
            }
        }
    }

    static void validateProject(Map<String,Object> data) {
        String result = choice(data, "acceptanceResult", "待验收", "通过", "需整改");
        String day = date(data, "acceptanceDate");
        if ("通过".equals(result) || "需整改".equals(result))
            require(!day.isEmpty() && day.compareTo(TODAY) <= 0, "请填写不晚于业务日的验收日期");
    }

    private static String date(Map<String,Object> row, String field) {
        String value = text(row.get(field));
        return value.isEmpty() ? "" : validDate(value);
    }

    private static String choice(Map<String,Object> row, String field, String... options) {
        String value = text(row.get(field));
        require(value.isEmpty() || List.of(options).contains(value), "档案选项无效，请重新选择");
        return value;
    }
}
