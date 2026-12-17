package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** The site and its meters are two views of the same measurement. */
final class Monitoring {
    private static final Map<String,String> METERS = Map.of("液位计", "level", "水表", "water");

    static void validate(Map<String,Object> device) {
        var field = METERS.get(device.get("type"));
        if (field == null || text(device.get("reading")).isEmpty()) return;
        boolean level = "level".equals(field);
        device.put("reading", quantity(device.get("reading"), level ? "液位" : "用水量", 0, level ? 100 : 100000000));
    }

    static void sync(Change c, Map<String,Object> row, Map<String,Object> prev) {
        if (c.key.equals("sites")) {
            updateSite(c, row, prev);
        } else if (LEVEL_RULE.equals(c.id)) {
            for (var site : c.rows("sites")) checkLevel(c, site);
        } else if (c.key.equals("devices")) {
            if ("离线".equals(row.get("status")) && !"离线".equals(prev.get("status"))) {
                AlertWorkflow.alert(c, row, "设备离线", row.get("name") + " 通信中断",
                        "低风险", "", text(row.get("id")), "", true);
            }
            String field = METERS.get(row.get("type"));
            if (field == null || text(row.get("reading")).isEmpty()) return;
            if (List.of("site","company","type","reading").stream().allMatch(k -> same(row.get(k), prev.get(k)))) return;
            for (var site : c.rows("sites")) {
                if (!matches(site, row) || same(site.get(field), row.get("reading"))) continue;
                var before = new LinkedHashMap<>(site);
                site.put(field, row.get("reading"));
                c.touch("sites", site);
                c.event(site, "设备读数回写", row.get("name") + " · " + row.get("reading") + row.get("unit"));
                updateSite(c, site, before);
            }
        }
    }

    private static boolean same(Object a, Object b) {
        return a instanceof Number && b instanceof Number ? decimal(a).compareTo(decimal(b)) == 0 : Objects.equals(a, b);
    }

    private static boolean matches(Map<String,Object> site, Map<String,Object> device) {
        return site.get("name").equals(device.get("site")) && site.get("company").equals(device.get("company"));
    }

    private static void updateSite(Change c, Map<String,Object> site, Map<String,Object> prev) {
        boolean levelChanged = !same(site.get("level"), prev.get("level"));
        if (!levelChanged && same(site.get("water"), prev.get("water"))) return;
        history(site, "samples").add(map("time", c.now, "level", site.get("level"), "water", site.get("water")));
        for (var meter : c.rows("devices")) {
            String field = METERS.get(meter.get("type"));
            if (field == null || !matches(site, meter) || same(site.get(field), prev.get(field))) continue;
            if (same(meter.get("reading"), site.get(field))) continue;
            meter.put("reading", site.get(field));
            c.touch("devices", meter);
            c.event(meter, "同步点位读数", site.get("name") + " · " + site.get(field) + meter.get("unit"));
        }
        if (levelChanged) checkLevel(c, site);
    }

    private static void checkLevel(Change c, Map<String,Object> site) {
        var rule = c.get("rules", LEVEL_RULE);
        var level = decimal(site.get("level"));
        var threshold = decimal(rule.get("value"));
        if ("启用".equals(rule.get("status")) && level.compareTo(threshold) >= 0) {
            String reason = site.get("name") + " 液位 " + level.stripTrailingZeros().toPlainString()
                    + "%，预警值 " + threshold.stripTrailingZeros().toPlainString() + "%";
            AlertWorkflow.alert(c, site, "暂存液位超限", reason, "高风险", "", text(site.get("id")), "", true);
        }
    }
}
