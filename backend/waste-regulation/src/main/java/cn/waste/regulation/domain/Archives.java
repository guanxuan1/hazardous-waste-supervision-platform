package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Resource field allowlist and relationships shared by the archive and maintenance screens. */
final class Archives {
    private record Resource(String fields, String defaultStatus, String... editors) {}
    private static final Map<String,Resource> TYPES = Map.ofEntries(
        Map.entry("companies", new Resource("type contact phone address", "正常", "审批员")),
        Map.entry("sites", new Resource("company storage code capacity level water", "正常", "企业经办人", "审批员")),
        Map.entry("vehicles", new Resource("plate driver capacity codes expiry", "在线", "调度员")),
        Map.entry("people", new Resource("company role phone expiry", "正常", "审批员")),
        Map.entry("devices", new Resource("company site type reading unit calibration note", "在线", "运维员")),
        Map.entry("wastes", new Resource("code category package", "启用", "审批员")),
        Map.entry("contracts", new Resource("company destination expiry", "生效中", "审批员")),
        Map.entry("reagents", new Resource("company site usage factor", "正常", "企业经办人")),
        Map.entry("checks", new Resource("company owner note", "待检查", "核查员")),
        Map.entry("messages", new Resource("company content reply", "已发送", "企业经办人", "核查员")),
        Map.entry("reports", new Resource("company period note", "草稿", "企业经办人")),
        Map.entry("interfaces", new Resource("type endpoint note", "未接入", "运维员")),
        Map.entry("models", new Resource("version type note", "未接入", "运维员")),
        Map.entry("rules", new Resource("type value unit version", "待配置", "运维员")),
        Map.entry("users", new Resource("role account company", "启用"))
    );
    private static final Map<String,String> UNIQUE = Map.of(
            "vehicles", "plate", "companies", "name", "users", "account", "wastes", "code", "rules", "name");
    private static final Map<String,List<String>> REFERENCES = Map.of(
            "vehicles", List.of("plate"), "companies", List.of("name", "type"), "sites", List.of("name", "company"),
            "wastes", List.of("code"), "people", List.of("name"));
    private static final Set<String> BUILT_INS = Set.of(LEVEL_RULE, WEIGHT_RULE);

    static void apply(Change c, Map<String,Object> row) {
        Resource resource = TYPES.get(c.key);
        require(resource != null, "不支持此档案");
        c.allow(resource.editors());
        if (c.action.equals("delete")) {
            c.allow();
            require(!c.id.equals(ADMIN_ID), "内置演示管理员不可删除");
            require(row != null && !BUILT_INS.contains(c.id), "内置规则请通过状态停用，不可删除");
            require(!referenced(c, row), "仍有相关档案或业务记录，请保留原档案", 409);
            c.delete();
            c.event(row, "删除档案", text(row.get("name")));
            return;
        }
        require(c.action.equals("save"), "未知操作");
        var old = row == null ? new LinkedHashMap<String,Object>() : new LinkedHashMap<>(row);
        var data = map("zone", "东部园区", "date", TODAY, "status", resource.defaultStatus());
        data.putAll(old);
        for (String key : (resource.fields() + " name status date zone").split(" ")) {
            if (c.fields.containsKey(key)) data.put(key, text(c.fields.get(key)));
            else data.putIfAbsent(key, "");
        }
        if (c.key.equals("vehicles") && text(data.get("name")).isEmpty()) data.put("name", data.get("plate"));
        mandatory(data.get("name"), "名称");
        data.put("date", text(data.get("date")).isEmpty() ? TODAY : validDate(data.get("date")));
        if (!text(data.get("expiry")).isEmpty()) data.put("expiry", validDate(data.get("expiry")));
        String identity = UNIQUE.get(c.key);
        if (identity != null) c.unique(identity, mandatory(data.get(identity), "唯一标识"));
        if (row != null && REFERENCES.getOrDefault(c.key, List.of()).stream().anyMatch(k -> !Objects.equals(old.get(k), data.get(k)))) {
            require(!referenced(c, row), "此记录已被引用，不能更改对应的名称或编号", 409);
        }
        validate(c, old, data);
        if (row == null) row = c.add(c.key, data);
        else row.putAll(data);
        String detail = text(row.get("name")) + (c.note.isEmpty() ? "" : " · " + c.note);
        if (c.key.equals("rules") || c.key.equals("users")) {
            detail += " · " + (old.isEmpty() ? "" : describe(old) + " → ") + describe(data);
        }
        c.event(row, old.isEmpty() ? "新增档案" : "更新档案", detail);
        Monitoring.sync(c, row, old);
    }

    private static String describe(Map<String,Object> row) {
        if (row.containsKey("account")) return row.get("account") + " " + row.get("role") + " " + row.get("status");
        return row.get("status") + " " + row.get("value") + row.get("unit") + " v" + row.get("version");
    }

    private static boolean referenced(Change c, Map<String,Object> row) {
        Object name = row.get("name");
        for (String kind : PREFIX.keySet()) {
            for (var other : c.rows(kind)) {
                if (other == row) continue;
                if (c.id.equals(other.get("source"))) return true;
                boolean match = switch (c.key) {
                    case "companies" -> name.equals(other.get("company")) || name.equals(other.get("destination"));
                    case "people" -> name.equals(other.get("owner")) || name.equals(other.get("driver"));
                    case "sites" -> name.equals(other.get("site")) && row.get("company").equals(other.get("company"));
                    case "vehicles" -> row.get("plate").equals(other.get("plate"));
                    case "wastes" -> row.get("code").equals(other.get("code")) || splitCodes(text(other.get("codes"))).contains(row.get("code"));
                    default -> false;
                };
                if (match) return true;
            }
        }
        return false;
    }

    private static void validate(Change c, Map<String,Object> old, Map<String,Object> v) {
        switch (c.key) {
            case "vehicles" -> {
                var capacity = mass(v.get("capacity"), "核载量");
                v.put("capacity", capacity);
                if (!old.isEmpty() && c.rows("batches").stream().anyMatch(b -> old.get("plate").equals(b.get("plate"))
                        && Set.of("已派车", "在途").contains(b.get("status")))) {
                    require(List.of("driver","codes","expiry").stream().allMatch(k -> Objects.equals(old.get(k), v.get(k)))
                            && capacity.compareTo(decimal(old.get("capacity"))) == 0,
                            "车辆有未完成任务，暂不能更改运输条件", 409);
                }
            }
            case "sites" -> {
                require(c.rows("sites").stream().noneMatch(s -> !c.id.equals(s.get("id"))
                        && s.get("company").equals(v.get("company")) && s.get("name").equals(v.get("name"))),
                        "同一企业的产废点名称重复", 409);
                v.put("capacity", mass(v.get("capacity"), "暂存容量"));
                v.put("level", quantity(v.get("level"), "液位", 0, 100));
                v.put("water", quantity(v.get("water"), "用水量", 0, 100000000));
            }
            case "devices" -> Monitoring.validate(v);
            case "users" -> {
                if (ADMIN_ID.equals(c.id)) {
                    require(v.get("account").equals("demo00") && v.get("status").equals("启用") && v.get("role").equals(ADMIN),
                            "内置演示管理员不可停用或更改账号、岗位");
                }
                require(ROLES.contains(v.get("role")) && Set.of("启用","停用").contains(v.get("status")), "请选择有效岗位和账号状态");
                require(!text(v.get("account")).equalsIgnoreCase("system"), "系统保留账号不可使用");
            }
            case "reagents" -> {
                v.put("usage", quantity(v.get("usage"), "消耗量", 0, 100000000));
                v.put("factor", quantity(v.get("factor"), "产废系数", 0, 100000000));
                require(c.rows("sites").stream().anyMatch(s -> s.get("name").equals(v.get("site")) &&
                        s.get("company").equals(v.get("company"))), "请核对试剂所属企业和产废点");
            }
            case "checks" -> {
                if ("已完成".equals(v.get("status"))) mandatory(v.get("note"), "现场核查记录");
            }
            case "rules" -> {
                if (!BUILT_INS.contains(c.id)) return;
                boolean level = LEVEL_RULE.equals(c.id);
                String unit = level ? "%" : "吨";
                require(v.get("name").equals(level ? "液位预警阈值" : "计量差额提醒"), "此内置规则不能更名");
                require(unit.equals(v.get("unit")), "此规则请使用单位 " + unit);
                require(Set.of("启用","停用","待配置").contains(v.get("status")), "请指定规则运行状态");
                v.put("value", level ? quantity(v.get("value"), "液位阈值", 1, 100)
                        : quantity(v.get("value"), "差额阈值", 0, 100000000));
            }
        }
    }
}
