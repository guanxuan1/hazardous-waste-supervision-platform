package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.TraceInput.*;

/** Evidence visible to the caller. These indicators never advance the workflow. */
final class BatchTrust {
    private static final String OK = "已核验", GAP = "待补证", REVIEW = "待复核", OFF = "待接入", NA = "不适用";
    private record Item(String name, String stage, String status, String detail) {}
    private record Layer(String name, String status, long passed, long total, List<Item> items) {}

    private final Map<String,List<Map<String,Object>>> data;
    private final Map<String,Object> b;
    private final boolean water;
    private final FiveSources five;
    private final List<Map<String,Object>> issues;

    private BatchTrust(Registry visible, Map<String,Object> row, FiveSources evidence) {
        data = visible.data();
        b = row;
        water = BatchIndex.water(b);
        five = evidence;
        issues = data.get("alerts").stream().filter(a -> b.get("id").equals(a.get(water ? "source" : "batch"))).toList();
    }

    static Map<String,Object> assess(Registry visible, Map<String,Object> b, FiveSources evidence) {
        var t = new BatchTrust(visible, b, evidence);
        var layers = List.of(t.source(), t.process(), t.content());
        return map("status", status(layers.stream().map(Layer::status).toList()), "layers", layers);
    }

    private static String status(List<String> states) {
        for (String state : List.of(REVIEW, GAP, OFF, OK)) if (states.contains(state)) return state;
        return NA;
    }

    private static Layer layer(String name, Item... checks) {
        var states = Arrays.stream(checks).map(Item::status).toList();
        return new Layer(name, status(states), Collections.frequency(states, OK),
                states.size() - Collections.frequency(states, NA), List.of(checks));
    }

    private static String day(Object value) {
        String date = text(value);
        return date.length() >= 10 ? date.substring(0, 10) : "";
    }

    private Item qualification(boolean vehicle) {
        String label = vehicle ? "车辆资质" : "人员资质", stage = water ? "派车" : "计量";
        String key = text(b.get(vehicle ? "plate" : "driver"));
        if (key.isEmpty()) return new Item(label, stage, GAP, vehicle ? "待派车" : "待指定驾驶员");
        var rows = data.get(vehicle ? "vehicles" : "people").stream()
                .filter(r -> key.equals(r.get(vehicle ? "plate" : "name")))
                .filter(r -> vehicle || "驾驶员".equals(r.get("role"))).toList();
        if (rows.size() != 1) return new Item(label, stage, GAP, "当前可见档案无法唯一匹配");
        var r = rows.getFirst();
        String date = day(b.get(water ? "collectDay" : "handoverAt"));
        if (date.isBlank()) date = day(b.get(water ? "day" : "slot"));
        if (date.isBlank()) date = day(b.get("date"));
        String expiry = day(r.get("expiry"));
        if (date.isEmpty() || expiry.isEmpty()) return new Item(label, stage, GAP, "待补作业日期或证件有效期");
        if (expiry.compareTo(date) < 0) return new Item(label, stage, REVIEW, "证件在作业日前已到期 · " + expiry);
        if (List.of("停用", "异常", "维修中", "已停用").contains(text(r.get("status"))))
            return new Item(label, stage, REVIEW, "档案状态 · " + r.get("status"));
        if (text(r.get(vehicle ? "licence" : "qualificationNo")).isEmpty())
            return new Item(label, stage, GAP, "有效期至 " + expiry + " · 缺少可见证件编号");
        return new Item(label, stage, OK, "档案有证件编号，作业日处于有效期内 · 至 " + expiry);
    }

    private Optional<Map<String,Object>> device(Map<String,Object> reading) {
        String source = text(reading.get("source"));
        if (source.isEmpty()) return Optional.empty();
        var matches = data.get("devices").stream().filter(d -> Objects.equals(d.get("company"), b.get("company"))
                && Objects.equals(d.get("site"), b.get("site"))
                && (source.equals(d.get("id")) || source.equals(d.get("serialNumber")))).toList();
        return matches.size() == 1 ? Optional.of(matches.getFirst()) : Optional.empty();
    }

    private Item calibration(List<Map<String,Object>> readings) {
        boolean missing = readings.isEmpty();
        for (var o : readings) {
            String date = day(o.get("at")), until = day(o.get("calibratedUntil"));
            var d = device(o).orElse(Map.of());
            String start = day(d.get("calibration")), end = day(d.get("calibrationExpiry"));
            if ("异常".equals(d.get("meterReview")))
                return new Item("校准有效期", "计量", REVIEW, "计量设备档案核查异常");
            if (!date.isEmpty() && ((!until.isEmpty() && until.compareTo(date) < 0)
                    || (!end.isEmpty() && end.compareTo(date) < 0)))
                return new Item("校准有效期", "计量", REVIEW, "采集时已过校准期");
            missing |= date.isEmpty() || until.isEmpty() || start.isEmpty() || start.compareTo(date) > 0
                    || end.isEmpty() || !"通过".equals(d.get("meterReview"));
        }
        return new Item("校准有效期", "计量", missing ? GAP : OK,
                missing ? "待补采集时有效的校准档案与核查结果" : "采集时间在已核查的校准期内");
    }

    private Layer source() {
        // Source quality checks the newest reading, even if modelling can still use an older valid one.
        var readings = FiveSources.KINDS.stream().filter(METERS::contains).map(five::latest)
                .filter(Objects::nonNull).toList();
        long matched = readings.stream().filter(o -> device(o).isPresent()).count();
        String invalid = readings.stream().map(FiveSources::quality).filter(q -> !"有效".equals(q))
                .distinct().reduce((x, y) -> x + "、" + y).orElse("");
        var gps = five.latest("gps");
        boolean simulated = gps != null && Boolean.TRUE.equals(gps.get("simulated"));
        boolean drift = gps != null && Boolean.TRUE.equals(gps.get("drift"));
        boolean located = gps != null && "有效".equals(FiveSources.quality(gps)) && gps.get("lat") != null && gps.get("lon") != null;
        boolean uncertain = !invalid.isEmpty() && readings.stream().allMatch(o -> {
            String q = FiveSources.quality(o);
            return q.contains("待补") || q.contains("待核") || "有效".equals(q);
        });
        return layer("源头可信",
                new Item("设备身份", "计量", matched > 0 && matched == readings.size() ? OK : GAP,
                        readings.isEmpty() ? "缺少计量设备来源" : matched + "/" + readings.size() + " 个来源匹配本企业点位档案"),
                calibration(readings),
                new Item("读数稳定性", "计量", uncertain || readings.isEmpty() ? GAP : !invalid.isEmpty() ? REVIEW : OK,
                        !invalid.isEmpty() ? invalid : five.meters.isEmpty() ? "无有效稳定读数" : five.meters.size() + " 类有效稳定读数"),
                new Item("现场视频", "计量", OFF, "未接入现场视频核验"),
                qualification(false), qualification(true),
                new Item("地理位置", water ? "派车" : "轨迹", simulated ? OFF : located ? OK : drift ? REVIEW : GAP,
                        simulated ? "仅模拟起点坐标，未接入真实定位" : located ? "有效在途定位记录" : gps == null || "有效".equals(FiveSources.quality(gps))
                                ? "缺少有效在途定位" : FiveSources.quality(gps)));
    }

    private Layer process() {
        int parties = confirmed(b).size();
        boolean confirmed = water ? "已接收".equals(b.get("status"))
                : !text(b.get("manifest")).isEmpty() && parties == PARTIES.size()
                && (!b.containsKey("manifestStatus") || List.of("已确认", "已办结").contains(b.get("manifestStatus")));
        boolean handover = b.get(water ? "collected" : "handover") != null && b.get("received") != null;
        return layer("过程可信",
                new Item("电子联单", water ? "联单" : "凭证", confirmed ? OK : GAP,
                        water ? "收水联单 · " + b.get("status") : text(b.get("manifest")).isEmpty() ? "尚未关联联单"
                        : (Boolean.TRUE.equals(b.get("demoBatch")) ? "模拟联单确认 " : "当前联单确认 ") + parties + "/3 方 · " + text(b.getOrDefault("manifestStatus", b.get("manifest")))),
                new Item("交接记录", water ? "接收" : "签收", handover ? OK : GAP,
                        handover ? "两端计量已登记，量差见内容校验" : "待补齐收运与接收两端计量"),
                new Item("哈希链", "凭证", OFF, "仅有批次号摘要，未接入逐环节哈希链"),
                new Item("可信时间戳", "凭证", OFF, "仅有业务时间，未接入可信时间戳"),
                new Item("多方存证", "凭证", OFF, "未接入独立多方存证服务"));
    }

    private Item ledger(Object balance) {
        var ledger = observations(b).stream().filter(o -> "ledger".equals(o.get("kind"))).reduce((a, z) -> z);
        if (balance == null || ledger.isEmpty() || !(ledger.get().get("check") instanceof Map<?,?> check)
                || !Boolean.TRUE.equals(check.get("enabled")))
            return new Item("账实分级", water ? "入库" : "处置", GAP, "缺少台账或有效分级结果");
        boolean conflict = Boolean.TRUE.equals(check.get("conflict"));
        String level = issues.stream().filter(a -> "账实偏差".equals(a.get("type")))
                .map(a -> text(a.get("level"))).findFirst().orElse("待核定等级");
        return new Item("账实分级", "处置", conflict ? REVIEW : OK,
                "台账差 " + balance + " 吨 · " + (conflict ? level : "未超登记限值"));
    }

    private Layer content() {
        var result = TraceChecks.calculate(b, five);
        Object diff = result.get("declaredMinusTheoryT");
        Object from = b.get(water ? "collected" : "handover"), to = b.get("received");
        boolean comparable = from != null && to != null;
        boolean mismatch = comparable && decimal(from).compareTo(decimal(to)) != 0;
        boolean manifestMismatch = b.get("manifestWeight") != null && to != null
                && decimal(b.get("manifestWeight")).compareTo(decimal(to)) != 0;
        long open = issues.stream().filter(a -> !"已办结".equals(a.get("status"))).count();
        return layer("内容可信",
                new Item("系数校验", water ? "计划" : "试剂", diff == null ? GAP : decimal(diff).signum() == 0 ? OK : GAP,
                        diff == null ? "缺少本批系数校验结果" : "申报减理论量 " + diff + " 吨"
                                + (decimal(diff).signum() == 0 ? "" : " · 待补差异判定依据")),
                new Item("五源比对", "计量", five.conflict ? REVIEW : five.count() == 5 && five.calibrated ? OK : GAP,
                        "有效 " + five.count() + "/5 源 · " + five.conclusion),
                new Item("两端量差", water ? "接收" : "签收", mismatch || manifestMismatch ? REVIEW : comparable ? OK : GAP,
                        (comparable ? "收运 " + from + " 吨，接收 " + to + " 吨，差 " + decimal(from).subtract(decimal(to)).abs().stripTrailingZeros().toPlainString()
                                + " 吨" : "待补齐两端计量") + (manifestMismatch ? " · 联单与签收量不一致" : "")),
                ledger(result.get("balanceT")),
                new Item("人工复核", "凭证", open > 0 ? REVIEW : issues.isEmpty() ? NA : OK,
                        open > 0 ? open + " 单未办结" : issues.isEmpty() ? "当前无可见关联工单" : "关联工单均已办结"));
    }
}
