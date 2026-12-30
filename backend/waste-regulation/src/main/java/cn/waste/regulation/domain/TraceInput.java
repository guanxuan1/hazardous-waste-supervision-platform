package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** Append-only, batch-scoped input from a local operator or a demo adapter. */
final class TraceInput {
    static final Set<String> METERS = Set.of("scale", "flow", "level");
    static final Set<String> PARTIES = Set.of("企业经办人", "驾驶员", "处置员");
    private TraceInput() {}

    static void collect(Change c, Map<String,Object> b) {
        var f = c.fields;
        String kind = mandatory(f.get("kind"), "证据类型");
        String source = mandatory(f.get("source"), "来源系统或设备号");
        String record = mandatory(f.get("recordId"), "源记录号");
        LocalDateTime at = time(f.get("at"));
        require(!at.isAfter(time(c.now).plusNanos(999999999)), "采集时间不能晚于服务器时间");
        require(c.rows("batches").stream().flatMap(x -> observations(x).stream())
                .noneMatch(x -> source.equals(x.get("source")) && record.equals(x.get("recordId"))),
                "源记录已登记，请核对原批次和证据", 409);

        var o = map("kind", kind, "source", source, "recordId", record, "at", at.toString(),
                "recordedAt", c.now, "role", c.role, "account", c.account, "note", c.note,
                "batch", c.id, "company", b.get("company"), "site", b.get("site"), "code", b.get("code"));
        if (c.simulated()) o.put("simulated", true);
        switch (kind) {
            case "reagent" -> reagent(c, b, o);
            case "monitor" -> {
                c.allow("运维员", "企业经办人");
                quality(c, o, at);
                if (c.simulated() && f.get("device") != null) o.put("device", f.get("device"));
                require(f.get("levelPct") != null || f.get("waterM3") != null, "请提供液位或用水读数");
                if (f.get("levelPct") != null) o.put("levelPct", quantity(f.get("levelPct"), "液位", 0, 100));
                if (f.get("waterM3") != null) o.put("waterM3", quantity(f.get("waterM3"), "用水量", 0, 100000000));
            }
            case "scale", "flow", "level", "gps", "duration" -> transport(c, b, o, at, kind);
            case "confirm" -> {
                c.allow("企业经办人", "驾驶员", "处置员");
                require("已处置".equals(b.get("status")), "请先完成处置", 409);
                String party = mandatory(f.get("party"), "确认方");
                require(PARTIES.contains(party) && (ADMIN.equals(c.role) || party.equals(c.role)), "不能代替其他方确认", 403);
                for (String key : List.of("manifest", "receipt")) {
                    require(mandatory(f.get(key), "联单号及当前回执号").equals(b.get(key)), "联单或回执不匹配", 409);
                    o.put(key, b.get(key));
                }
                require(!confirmed(b).contains(party), "该方已确认当前版本", 409);
                o.put("manifestRevision", b.getOrDefault("manifestRevision", 0));
                o.put("party", party);
            }
            case "ledger" -> {
                c.allow("企业经办人");
                require(b.get("handover") != null, "请先登记交接", 409);
                require(validDate(f.get("day")).equals(b.get("date")), "账实核算需对应同一批次业务日");
                o.put("day", b.get("date"));
                for (String key : List.of("openingT", "generatedT", "treatedT", "closingT")) {
                    o.put(key, quantity(f.get(key), "批次库存及发生量（吨）", 0, 100000000));
                }
                o.put("transferredT", b.get("handover"));
                uncertainty(c, o, "ledgerUncertaintyT", "账实差额合成标准不确定度（吨）");
            }
            default -> throw new RuleViolation(400, "不支持的证据类型");
        }
        if (FiveSources.KINDS.contains(kind)) o.put("quality", FiveSources.quality(o));
        history(b, "observations").add(o);
        if (FiveSources.KINDS.contains(kind) || "ledger".equals(kind)) {
            TraceChecks.evaluate(c, b, kind, o);
        }
        String measured = METERS.contains(kind) ? " · " + measure(o.get("tonnes")) + " 吨" : "";
        String applied = o.get("check") instanceof Map<?,?> x
                ? " · " + x.get("model") + " · " + x.get("rule") + " / " + x.get("version") : "";
        c.event(b, "登记链路证据", kind + " · " + source + " / " + record + measured + applied);
    }

    private static void reagent(Change c, Map<String,Object> b, Map<String,Object> o) {
        c.allow("企业经办人");
        var r = c.get("reagents", mandatory(c.fields.get("reagentId"), "试剂台账号"));
        require("正常".equals(r.get("status")) && r.get("company").equals(b.get("company"))
                && r.get("site").equals(b.get("site")) && r.get("date").equals(b.get("date")),
                "试剂台账须有效且与批次企业、点位和业务日一致");
        BigDecimal usage = mass(c.fields.get("usageKg"), "本批试剂消耗量（kg）");
        BigDecimal assigned = c.rows("batches").stream().flatMap(x -> observations(x).stream())
                .filter(x -> r.get("id").equals(x.get("reagentId"))).map(x -> decimal(x.get("usageKg")))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        require(assigned.add(usage).compareTo(decimal(r.get("usage"))) <= 0, "累计分摊超过试剂台账消耗量", 409);
        o.putAll(map("reagentId", r.get("id"), "reagent", r.get("name"), "usageKg", usage,
                "factor", r.get("factor"), "day", r.get("date")));
        IntensityCheck.allocate(c, b, o);
    }

    private static void uncertainty(Change c, Map<String,Object> o, String key, String label) {
        if (c.fields.get(key) == null && text(c.fields.get("uncertaintyBasis")).isEmpty()) return;
        var value = quantity(c.fields.get(key), label, 0, 100000000);
        require(value.signum() > 0, label + "必须大于零");
        o.put(key, value);
        o.put("uncertaintyBasis", mandatory(c.fields.get("uncertaintyBasis"), "标准不确定度标定依据"));
    }

    private static void quality(Change c, Map<String,Object> o, LocalDateTime at) {
        String until = validDate(c.fields.get("calibratedUntil"));
        require(c.fields.get("online") instanceof Boolean, "请提供采集时在线状态");
        boolean online = Boolean.TRUE.equals(c.fields.get("online"));
        String quality = !online ? "设备离线" : until.compareTo(at.toLocalDate().toString()) < 0 ? "校准过期" : "有效";
        for (var d : c.rows("devices")) {
            if (!d.get("id").equals(o.get("source"))) continue;
            require(Objects.equals(d.get("company"), o.get("company")) && Objects.equals(d.get("site"), o.get("site")),
                    "设备档案与本批次企业或点位不符");
            if (!"在线".equals(d.get("status"))) quality = "档案设备不可用";
        }
        o.putAll(map("online", online, "calibratedUntil", until, "quality", quality));
    }

    private static void transport(Change c, Map<String,Object> b, Map<String,Object> o, LocalDateTime at, String kind) {
        c.allow("驾驶员", "运维员");
        require(b.get("handover") != null, "请先登记本批次交接", 409);
        String task = task(b);
        require(!task.isBlank() && task.equals(mandatory(c.fields.get("task"), "任务号")), "任务与批次不匹配", 409);
        o.putAll(map("task", task, "plate", b.get("plate")));
        LocalDateTime start = time(eventTime(b, "handoverAt", "现场交接"));
        var f = c.fields;
        // Retain older GPS payloads without assuming the missing status was good.
        if ("gps".equals(kind) && !f.containsKey("online") && !f.containsKey("calibratedUntil")) {
            o.put("quality", "设备状态待补");
        } else {
            quality(c, o, at);
        }
        if ("gps".equals(kind)) {
            if (f.containsKey("uncertaintyM")) uncertainty(c, o, "uncertaintyM", "定位标准不确定度（米）");
            require(!at.isBefore(start) && (b.get("received") == null ||
                    !at.isAfter(time(eventTime(b, "receivedAt", "末端签收")))), "定位不在本次运输时段");
            o.put("lat", quantity(c.fields.get("lat"), "纬度", -90, 90));
            o.put("lon", quantity(c.fields.get("lon"), "经度", -180, 180));
            checkFlag(o, f, "drift", false, "定位漂移");
            return;
        }
        if (at.isBefore(start.minusMinutes(30)) || at.isAfter(start.plusMinutes(30))) {
            o.put("quality", "交接窗口外");
        }
        if (!"scale".equals(kind)) checkFlag(o, f, "pumpInterrupted", false, "泵送中断");
        if ("duration".equals(kind)) {
            if (f.containsKey("uncertaintyMinutes")) uncertainty(c, o, "uncertaintyMinutes", "时长标准不确定度（分钟）");
            var duration = quantity(f.get("minutes"), "现场作业时长（分钟）", 0, 1440);
            require(duration.signum() > 0, "作业时长必须大于零");
            o.put("minutes", duration);
            return;
        }
        checkFlag(o, f, "stable", true, "读数窗口不稳定");
        if ("level".equals(kind)) checkFlag(o, f, "postureOk", true, "车辆姿态异常");
        uncertainty(c, o, "uncertaintyT", "标准不确定度（吨）");
        String unit = mandatory(f.get("unit"), "计量单位");
        require("scale".equals(kind) ? Set.of("kg", "t").contains(unit) : "m3".equals(unit),
                "称重只收 kg 或 t，流量与已标定液位差只收 m3");
        BigDecimal raw = quantity(f.get("value"), "实测净值", 0, 100000000);
        BigDecimal tonnes = "kg".equals(unit) ? raw.movePointLeft(3) : raw;
        o.putAll(map("unit", unit, "value", raw));
        if ("m3".equals(unit)) {
            var density = quantity(f.get("densityKgM3"), "密度", 0, 1000000);
            require(density.signum() > 0, "密度必须大于零");
            o.put("densityKgM3", density);
            o.put("basis", mandatory(f.get("basis"), "密度及体积换算依据"));
            tonnes = raw.multiply(density).movePointLeft(3);
        }
        o.put("tonnes", tonnes);
    }

    private static void checkFlag(Map<String,Object> o, Map<String,Object> fields,
                                  String key, boolean expected, String message) {
        if (!fields.containsKey(key)) return;
        require(fields.get(key) instanceof Boolean, "请核对设备状态标识 " + key);
        o.put(key, fields.get(key));
        if ("有效".equals(o.get("quality")) && !Boolean.valueOf(expected).equals(fields.get(key))) {
            o.put("quality", message);
        }
    }

    static String task(Map<String,Object> b) {
        return text(b.get("plate")).isEmpty() ? "" : text(b.getOrDefault("task", "YS-" + b.get("id") + "-legacy"));
    }

    static String eventTime(Map<String,Object> b, String field, String name) {
        if (b.get(field) != null) return text(b.get(field));
        return history(b, "events").stream().filter(e -> name.equals(e.get("action")))
                .map(e -> text(e.get("time"))).findFirst().orElse("");
    }

    static Set<String> confirmed(Map<String,Object> b) {
        Set<String> parties = new TreeSet<>();
        for (var o : observations(b)) {
            if ("confirm".equals(o.get("kind")) && o.get("receipt").equals(b.get("receipt"))
                    && o.get("manifest").equals(b.get("manifest"))
                    && o.get("manifestRevision").equals(b.getOrDefault("manifestRevision", 0))) {
                parties.add(text(o.get("party")));
            }
        }
        return parties;
    }

    static List<Map<String,Object>> observations(Map<String,Object> b) {
        return b.containsKey("observations") ? history(b, "observations") : List.of();
    }

    private static LocalDateTime time(Object value) {
        try {
            return LocalDateTime.parse(text(value).replace(' ', 'T'));
        } catch (DateTimeParseException ex) {
            throw new RuleViolation(400, "请核对采集时间或交接事件，格式为 yyyy-MM-dd HH:mm:ss");
        }
    }
}
