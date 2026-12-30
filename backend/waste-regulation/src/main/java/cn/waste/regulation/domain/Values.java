package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;

public final class Values {
    private Values() {}

    public static final String TODAY = "2026-12-17";
    public static final String LEVEL_RULE = "GZ-2612-001";
    public static final String WEIGHT_RULE = "GZ-2612-002";
    public static final String ADMIN = "演示管理员";
    public static final String ADMIN_ID = "YH-2612-001";
    public static final Set<String> ROLES = Set.of(ADMIN, "企业经办人", "审批员", "调度员", "驾驶员",
            "处置员", "核查员", "复核员", "运维员", "网格员");
    public static final Map<String,String> PREFIX = Map.ofEntries(
            Map.entry("companies","QY"), Map.entry("sites","CD"), Map.entry("people","RY"),
            Map.entry("vehicles","CL"), Map.entry("devices","SB"), Map.entry("wastes","FW"),
            Map.entry("contracts","HT"), Map.entry("reagents","SJ"), Map.entry("batches","PC"),
            Map.entry("alerts","GD"), Map.entry("checks","JC"), Map.entry("messages","XX"),
            Map.entry("reports","BG"), Map.entry("interfaces","JK"), Map.entry("models","MX"),
            Map.entry("rules","GZ"), Map.entry("users","YH"), Map.entry("logs","RZ"),
            Map.entry("dossiers","YW"));

    public static void require(boolean ok, String message, int status) {
        if (!ok) throw new RuleViolation(status, message);
    }

    public static void require(boolean ok, String message) {
        require(ok, message, 400);
    }

    public static String text(Object value) {
        if (value == null) return "";
        require(value instanceof String || value instanceof Number, "字段格式不正确");
        String s = value.toString().strip();
        require(s.length() <= 2000 && !s.contains("\0"), "字段长度超出限制或包含非法字符");
        return s;
    }

    public static String mandatory(Object value, String caption) {
        String s = text(value);
        require(!s.isEmpty(), "请填写" + caption);
        return s;
    }

    public static BigDecimal decimal(Object value) {
        try {
            BigDecimal result = new BigDecimal(text(value));
            require(Math.abs((long)result.scale()) <= 100, "数值超出可用范围");
            return result;
        } catch (NumberFormatException e) {
            throw new RuleViolation(400, "请填写有效数字");
        }
    }

    static BigDecimal quantity(Object value, String caption, int min, int max) {
        BigDecimal number = decimal(mandatory(value, caption));
        require(number.compareTo(BigDecimal.valueOf(min)) >= 0 && number.compareTo(BigDecimal.valueOf(max)) <= 0,
                caption + "应在 " + min + " 到 " + max + " 之间");
        return number;
    }

    public static BigDecimal mass(Object value, String caption) {
        BigDecimal n = quantity(value, caption, 0, 100000000);
        require(n.signum() > 0 && n.stripTrailingZeros().scale() <= 3, caption + "必须大于零，最多保留三位小数");
        return n;
    }

    public static String measure(Object value) {
        BigDecimal n = decimal(value);
        return n.setScale(Math.max(2, n.stripTrailingZeros().scale())).toPlainString();
    }

    public static String validDate(Object value) {
        try {
            return LocalDate.parse(text(value)).toString();
        } catch (DateTimeParseException e) {
            throw new RuleViolation(400, "请填写正确日期，例如 " + TODAY);
        }
    }

    public static Set<String> splitCodes(String codes) {
        return new HashSet<>(Arrays.asList(codes.split("[\\s,，、;；]+")));
    }

    public static Map<String,Object> map(Object... pairs) {
        Map<String,Object> row = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) row.put((String)pairs[i], pairs[i + 1]);
        return row;
    }

    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> history(Map<String,Object> row, String key) {
        return (List<Map<String,Object>>) row.computeIfAbsent(key, k -> new ArrayList<>());
    }
}
