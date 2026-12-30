package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.LoginAccount;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Resource field allowlist and relationships shared by the archive and maintenance screens. */
final class Archives {
    private record Resource(String fields, String defaultStatus, String... editors) {}
    private static final Map<String,Resource> TYPES = Map.ofEntries(
        Map.entry("companies", new Resource("type contact phone address "
                + "regionCode creditCode industry businessScope permit permitExpiry annualLimit permitScope", "正常", "审批员")),
        Map.entry("sites", new Resource("company storage code capacity level "
                + "processType reagentGroup collectionMethod measurementMethod storageType storageProtection inspectionDate inspectionResult", "正常", "企业经办人", "审批员", "运维员")),
        Map.entry("vehicles", new Resource("plate driver capacity codes expiry volume availableFrom availableTo tracker team licence "
                + "carrier meterId", "在线", "调度员", "运维员")),
        Map.entry("people", new Resource("company role phone expiry "
                + "qualificationType qualificationScope qualificationNo duty", "正常", "审批员", "运维员")),
        Map.entry("devices", new Resource("company site type reading unit calibration note "
                + "sourceType serialNumber calibrationNo calibrationExpiry measurementError uncertainty stableSeconds meterReview", "在线", "运维员")),
        Map.entry("wastes", new Resource("code category package "
                + "objectClass classBasis declarationTemplate transportRule manifestRule disposalRule retentionRule exceptionRule ruleVersion ruleBasis", "启用", "审批员")),
        Map.entry("contracts", new Resource("company destination expiry "
                + "effectiveDate coveredCodes qualificationNo qualificationExpiry qualificationType qualificationScope", "生效中", "审批员")),
        Map.entry("reagents", new Resource("company site usage factor", "正常", "企业经办人")),
        Map.entry("checks", new Resource("company owner note", "待检查", "核查员")),
        Map.entry("messages", new Resource("company content reply", "已发送", "企业经办人", "核查员")),
        Map.entry("reports", new Resource("company period note", "草稿", "企业经办人")),
        Map.entry("interfaces", new Resource("type endpoint note", "未接入", "运维员")),
        Map.entry("users", new Resource("role account company", "启用"))
    );
    private static final Map<String,String> UNIQUE = Map.of(
            "vehicles", "plate", "companies", "name", "users", "account", "wastes", "code");
    private static final Map<String,List<String>> REFERENCES = Map.of(
            "vehicles", List.of("plate"), "companies", List.of("name", "type"), "sites", List.of("name", "company"),
            "wastes", List.of("code"), "people", List.of("name"));

    static void apply(Change c, Map<String,Object> row) {
        Resource resource = TYPES.get(c.key);
        require(resource != null, "不支持此档案");
        c.allow(resource.editors());
        require(row==null || !row.containsKey("policy"),"已发布矩阵不可覆盖或删除，请发布新版本",409);
        if (c.action.equals("delete")) {
            c.allow();
            require(!c.id.equals(ADMIN_ID), "内置演示管理员不可删除");
            require(row != null, "请指定需删除的记录");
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
        // A masked value from the read model may only preserve this record's existing number.
        if (AccessPolicy.MASK.equals(data.get("phone"))) {
            require(!text(old.get("phone")).isEmpty(), "请填写联系电话");
            data.put("phone", old.get("phone"));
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
        if ("wastes".equals(c.key)) require(RegulationPolicy.TYPES.contains(text(data.get("objectClass"))),
                "请指定监管对象分类");
        validate(c, old, data);
        ArchiveProfile.validate(c, old, data);
        if (row == null) row = c.add(c.key, data);
        else row.putAll(data);
        if (c.key.equals("companies") || c.key.equals("wastes")) BatchIndex.completePending(c, row);
        String detail = text(row.get("name")) + (c.note.isEmpty() ? "" : " · " + c.note);
        if (c.key.equals("users")) {
            detail += " · " + (old.isEmpty() ? "" : describe(old) + " → ") + describe(data);
        }
        if (c.key.equals("wastes")) {
            detail += " · " + text(data.get("code")) + " · " + text(data.get("objectClass"))
                    + " · 规则版本 " + text(data.get("ruleVersion"));
        }
        c.event(row, old.isEmpty() ? "新增档案" : "更新档案", detail);
        Monitoring.sync(c, row, old);
    }

    private static String describe(Map<String,Object> row) {
        return row.get("account") + " " + row.get("role") + " " + row.get("status");
    }

    private static boolean referenced(Change c, Map<String,Object> row) {
        Object name = row.get("name");
        for (String kind : PREFIX.keySet()) {
            for (var other : c.rows(kind)) {
                if (other == row) continue;
                if (c.id.equals(other.get("source"))) return true;
                boolean match = switch (c.key) {
                    case "reagents" -> "batches".equals(kind) && TraceInput.observations(other).stream()
                            .anyMatch(o -> c.id.equals(o.get("reagentId")));
                    case "companies" -> name.equals(other.get("company")) || name.equals(other.get("destination"));
                    case "people" -> name.equals(other.get("owner")) || name.equals(other.get("driver"));
                    case "sites" -> name.equals(other.get("site")) && row.get("company").equals(other.get("company"));
                    case "vehicles" -> row.get("plate").equals(other.get("plate"));
                    case "wastes" -> row.get("code").equals(other.get("code"))
                            || splitCodes(text(other.get("codes"))).contains(row.get("code"))
                            || splitCodes(text(other.get("coveredCodes"))).contains(row.get("code"));
                    default -> false;
                };
                if (match) return true;
            }
        }
        return false;
    }

    private static void validate(Change c, Map<String,Object> old, Map<String,Object> v) {
        switch (c.key) {
            case "companies" -> require(!LoginAccount.digits(text(v.get("phone"))).isEmpty(),
                    "请填写有效的企业认证联系电话，号码应有 7 至 16 位数字");
            case "vehicles" -> {
                var capacity = mass(v.get("capacity"), "核载量");
                v.put("capacity", capacity);
                String meter=text(v.get("meterId"));
                if (!meter.isEmpty() && !meter.equals(old.get("meterId"))) {
                    var device=c.get("devices",meter);
                    require(D1Operations.device(device) && text(device.get("type")).matches(".*(称重|流量|地磅|液位).*")
                            && c.visible("devices",device),"请关联可见范围内的计量设备",403);
                }
                String volume = text(v.get("volume"));
                if (!volume.isEmpty()) v.put("volume",mass(volume,"车辆容积").stripTrailingZeros().toPlainString());
                String from=text(v.get("availableFrom")), to=text(v.get("availableTo"));
                String time="([01][0-9]|2[0-3]):[0-5][0-9]";
                require((from.isEmpty() && to.isEmpty()) || (from.matches(time) && to.matches(time) && from.compareTo(to)<0),
                        "可用时段请同时填写起止时间，结束时间须晚于开始时间");
                if (!old.isEmpty() && c.rows("batches").stream().anyMatch(b -> old.get("plate").equals(b.get("plate"))
                        && Set.of("已派车", "在途").contains(b.get("status")))) {
                    require(List.of("driver","codes","expiry","volume","availableFrom","availableTo").stream()
                            .allMatch(k -> text(old.get(k)).equals(text(v.get(k))))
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
            }
            case "devices" -> {
                require(D1Operations.device(v),"请选择业务所需的计量、视频或定位设备");
                Monitoring.validate(v);
            }
            case "users" -> {
                if (ADMIN_ID.equals(c.id)) {
                    require(v.get("account").equals("demo00") && v.get("status").equals("启用") && v.get("role").equals(ADMIN),
                            "内置演示管理员不可停用或更改账号、岗位");
                }
                require(ROLES.contains(v.get("role")) && Set.of("启用","停用").contains(v.get("status")), "请选择有效岗位和账号状态");
                require(!text(v.get("account")).equalsIgnoreCase("system"), "系统保留账号不可使用");
                if ("网格员".equals(v.get("role"))) {mandatory(v.get("company"),"责任网格");mandatory(v.get("zone"),"责任辖区");}
                String type = LoginAccount.companyType(text(v.get("role")));
                if (!type.isEmpty() && "启用".equals(v.get("status"))
                        && !LoginAccount.cityDispatch(text(v.get("role")),text(v.get("company")))) {
                    require(c.rows("companies").stream().anyMatch(org -> type.equals(org.get("type"))
                            && "正常".equals(org.get("status")) && org.get("name").equals(v.get("company"))),
                            "请为该岗位选择正常的" + type);
                }
            }
            case "reagents" -> {
                v.put("usage", quantity(v.get("usage"), "消耗量", 0, 100000000));
                v.put("factor", quantity(v.get("factor"), "产废系数", 0, 100000000));
                if (!old.isEmpty() && referenced(c, old)) {
                    var allocated = c.rows("batches").stream().flatMap(b -> TraceInput.observations(b).stream())
                            .filter(o -> c.id.equals(o.get("reagentId"))).map(o -> decimal(o.get("usageKg")))
                            .reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add);
                    require(decimal(v.get("usage")).compareTo(allocated) >= 0
                            && List.of("company","site","date").stream().allMatch(k -> Objects.equals(v.get(k),old.get(k))),
                            "不能修改已分摊台账的归属、日期或将消耗量调至已分摊量以下", 409);
                }
                require(c.rows("sites").stream().anyMatch(s -> s.get("name").equals(v.get("site")) &&
                        s.get("company").equals(v.get("company"))), "请核对试剂所属企业和产废点");
            }
            case "checks" -> {
                if ("已完成".equals(v.get("status"))) mandatory(v.get("note"), "现场核查记录");
            }
        }
    }
}
