package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.TraceInput.observations;

/** Simulated sources only. Real observations stay append-only and go through exactly the same checks. */
final class DemoCollection {
    private DemoCollection() {}

    private static List<Map<String,Object>> matchingSites(Registry registry, Map<String,Object> b) {
        return registry.data().get("sites").stream().filter(s -> Objects.equals(s.get("company"), b.get("company"))
                && Objects.equals(s.get("name"), b.get("site")) && Objects.equals(s.get("code"), b.get("code"))
                && (b.get("siteId") == null || b.get("siteId").equals(s.get("id")))
                && "正常".equals(s.get("status")) && "dongguan".equals(s.get("scenario"))).toList();
    }

    static boolean available(Registry registry, Map<String,Object> b) {
        var sites = matchingSites(registry, b);
        if (sites.size() != 1) return false;
        var site = sites.getFirst();
        return site.get("latitude") != null && site.get("longitude") != null
                || observations(b).stream().anyMatch(o -> "gps".equals(o.get("kind")));
    }

    private static Map<String,Object> site(Change c, Map<String,Object> b) {
        var site = matchingSites(c.snapshot(), b);
        require(site.size() == 1, "请核对本批东莞模拟点位", 409);
        return site.getFirst();
    }

    private static void record(Change c, Map<String,Object> b, String kind, String at, Map<String,Object> values) {
        String id = text(b.get("id"));
        String source = "SIM-DG-" + kind.toUpperCase(Locale.ROOT);
        String ref = FiveSources.KINDS.contains(kind) ? TraceInput.task(b) : id;
        values.putAll(map("kind", kind, "source", source, "recordId", ref + "-" + kind,
                "at", at, "note", "东莞测试版模拟采集 · 非实测"));
        if ("monitor".equals(kind) || FiveSources.KINDS.contains(kind)) {
            values.putAll(map("online", true, "calibratedUntil", LocalDate.parse(at.substring(0, 10)).plusYears(1).toString()));
        }
        c.batchStep(id, "collect", values, true);
    }

    static void origin(Change c, Map<String,Object> b) {
        var site = site(c, b);
        String at = b.get("date") + "T09:00:00";
        var devices = c.rows("devices").stream().filter(d -> b.get("company").equals(d.get("company"))
                && b.get("site").equals(d.get("site")) && "液位计".equals(d.get("type"))).toList();
        // Do not simulate away a device outage or silently select between multiple instruments.
        if (devices.size() == 1 && "在线".equals(devices.getFirst().get("status"))
                && "%".equals(devices.getFirst().get("unit")) && devices.getFirst().get("reading") != null) {
            var device = devices.getFirst();
            String sampled = at;
            if (site.get("samples") instanceof List<?>) {
                sampled = history(site, "samples").stream()
                        .filter(s -> s.get("level") != null && decimal(s.get("level")).compareTo(decimal(device.get("reading"))) == 0)
                        .map(s -> text(s.get("time"))).filter(t -> t.startsWith(b.get("date") + " ") && t.compareTo(c.now) <= 0)
                        .max(String::compareTo).orElse(at);
            }
            record(c, b, "monitor", sampled, map("levelPct", device.get("reading"), "device", device.get("id")));
        } else if (devices.isEmpty() && site.get("level") != null) {
            record(c, b, "monitor", at, map("levelPct", site.get("level")));
        }
        if (!RegulationPolicy.LAB.equals(b.get("objectClass"))) return;
        var matching = c.rows("reagents").stream().filter(r -> b.get("company").equals(r.get("company"))
                && b.get("site").equals(r.get("site")) && b.get("date").equals(r.get("date"))
                && "正常".equals(r.get("status"))).toList();
        if (matching.size() != 1) return;
        var r = matching.getFirst();
        if (r.get("factor") == null || decimal(r.get("factor")).signum() <= 0
                || c.rows("rules").stream().anyMatch(rule -> "产废强度系数".equals(rule.get("type"))
                && RuleGovernance.enabled(rule) && r.get("name").equals(rule.get("reagent")))) return;
        // Test-only estimate, not an independently measured or governed intensity.
        var kg = decimal(b.get("amount")).movePointRight(3).divide(decimal(r.get("factor")), 3, RoundingMode.HALF_UP);
        var assigned = c.rows("batches").stream().flatMap(x -> observations(x).stream())
                .filter(x -> r.get("id").equals(x.get("reagentId"))).map(x -> decimal(x.get("usageKg")))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (kg.signum() > 0 && kg.add(assigned).compareTo(decimal(r.get("usage"))) <= 0) {
            record(c, b, "reagent", at, map("reagentId", r.get("id"), "usageKg", kg));
        }
    }

    static void transport(Change c, Map<String,Object> b) {
        require(Set.of("驾驶员", "运维员").contains(c.role), "请由本次司机或产业中心采集", 403);
        require("在途".equals(b.get("status")) && b.get("handover") != null && b.get("handoverAt") != null
                && !text(b.get("task")).isEmpty() && Clearance.photo(b), "请先完成本次任务的影像和交接", 409);
        var site = site(c, b);
        var existing = new FiveSources(b);
        require(existing.count() < FiveSources.KINDS.size(), "五源已齐，无需重复采集", 409);
        String at = text(b.get("handoverAt"));
        var quantity = decimal(b.get("handover"));
        var added = new ArrayList<String>();
        for (String kind : FiveSources.KINDS) {
            if (existing.latest(kind) != null) continue;
            var f = map("task", TraceInput.task(b), "uncertaintyBasis", "东莞模拟标定");
            switch (kind) {
                case "scale", "level", "flow" -> {
                    f.putAll(map("stable", true, "uncertaintyT", new BigDecimal("0.001"), "value", quantity));
                    if ("scale".equals(kind)) f.put("unit", "t");
                    else f.putAll(map("unit", "m3", "densityKgM3", 1000, "basis", "模拟密度 1000 kg/m³",
                            "pumpInterrupted", false, "postureOk", true));
                }
                case "duration" -> f.putAll(map("minutes", minutes(b), "uncertaintyMinutes", 1, "pumpInterrupted", false));
                case "gps" -> {
                    require(site.get("latitude") != null && site.get("longitude") != null,
                            "模拟起点缺少坐标，请先核对点位或手动登记", 409);
                    f.putAll(map("lat", site.get("latitude"), "lon", site.get("longitude"),
                            "uncertaintyM", 5, "drift", false));
                }
                default -> throw new IllegalStateException(kind);
            }
            record(c, b, kind, at, f);
            added.add(FiveSources.NAMES.get(kind));
        }
        require(!added.isEmpty(), "已登记的异常读数须人工核验，模拟采集不会覆盖", 409);
        c.event(b, "一键模拟采集", String.join("、", added) + " · 起点取产废点坐标 · 非实测");
    }

    private static int minutes(Map<String,Object> b) {
        if (b.get("dispatchDecision") instanceof Map<?,?> plan && plan.get("trip") instanceof Map<?,?> trip
                && trip.get("serviceBreakdown") instanceof List<?> stops) {
            for (Object stop : stops) {
                if (stop instanceof Map<?,?> s && b.get("id").equals(s.get("id")) && s.get("minutes") instanceof Number n
                        && n.intValue() > 0 && n.intValue() <= 1440) return n.intValue();
            }
        }
        return ServiceTimes.MINIMUM;
    }

    static void ledger(Change c, Map<String,Object> b) {
        if (b.get("handoverAt") == null || observations(b).stream().anyMatch(o -> "ledger".equals(o.get("kind")))) return;
        if (decimal(b.get("amount")).compareTo(decimal(b.get("handover"))) != 0) return;
        record(c, b, "ledger", text(b.get("handoverAt")), map("day", b.get("date"), "openingT", 0,
                "generatedT", b.get("amount"), "treatedT", 0, "closingT", 0,
                "ledgerUncertaintyT", new BigDecimal("0.001"), "uncertaintyBasis", "模拟批次全量转出"));
    }
}
