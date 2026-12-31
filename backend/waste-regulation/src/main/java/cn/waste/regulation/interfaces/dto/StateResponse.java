package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.Clearance;
import cn.waste.regulation.domain.TransportFeedback;
import cn.waste.regulation.domain.RegulationPolicy;
import cn.waste.regulation.domain.WaterOutlook;
import cn.waste.regulation.domain.WaterInbox;
import cn.waste.regulation.domain.LabForecast;
import cn.waste.regulation.domain.LoadOptimizer;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.BatchTrace;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record StateResponse(long version, String today, Map<String,List<Map<String,Object>>> data, AccountView current,
                            Map<String,Object> forecast, Map<String,Object> waterOutlook, String dispatchModel,
                            List<Map<String,Object>> matrix, String asOf, List<MonthlyGeneration> waterGeneration, List<String> dispatchPlates, Boolean demoPc,
                            String demoDriverPlate, String demoJurisdiction, List<Map<String,Object>> gridOfficers) {
    public record MonthlyGeneration(String company, String zone, String period, Number generated) {}

    private static final Set<String> WATER_RECORDS = Set.of("filing", "change", "supplement", "closure",
            "waterTemplate", "agreement", "annual", "pickup", "waterPermit", "gridTask", "quarterMaterial");
    private static final Set<String> WATER_ALERTS = Set.of("收水交接异议");

    private static boolean waterRoute(Map<?,?> rule) {
        return "零散工业废水".equals(rule.get("route")) || "排入水体废水".equals(rule.get("route"));
    }

    // Narrow the authorised snapshot only. Contracts and notices live on water dossiers and their events.
    private static Registry waterView(Registry authorised) {
        var data = new LinkedHashMap<>(authorised.data());
        for (String key : List.of("batches", "wastes", "reagents", "contracts", "messages", "checks",
                "reports", "interfaces")) data.put(key, List.of());
        data.put("models",data.get("models").stream().filter(r -> "D-1".equals(r.get("scope"))).toList());
        data.put("dossiers", data.get("dossiers").stream()
                .filter(row -> WATER_RECORDS.contains(Values.text(row.get("kind")))).toList());
        var devices = data.get("devices");
        data.put("devices",devices.stream().filter(cn.waste.regulation.domain.D1Operations::device).toList());
        var sources = new HashSet<Object>();
        for (String key : List.of("dossiers", "devices", "sites")) {
            for (var row : data.get(key)) sources.add(row.get("id"));
        }
        // An investigator may see a water case without permission to read the source report.
        data.put("alerts", data.get("alerts").stream()
                .filter(row -> Values.text(row.get("batch")).isEmpty())
                .filter(row -> !Clearance.obsoleteWeighingSample(row))
                .filter(row -> sources.contains(row.get("source")) || WATER_ALERTS.contains(Values.text(row.get("type")))).toList());
        data.put("rules", data.get("rules").stream()
                .filter(row -> row.get("policy") instanceof Map<?,?> rule ? waterRoute(rule)
                        : "暂存监测".equals(row.get("type")) || "在途监控".equals(row.get("type"))).toList());
        // Drop activity for retired collections and filtered records. Keep account and deletion audit history.
        var excluded = new HashSet<Object>();
        for (String key : List.of("dossiers", "devices", "alerts", "rules", "models")) {
            for (var row : authorised.data().get(key)) excluded.add(row.get("id"));
            for (var row : data.get(key)) excluded.remove(row.get("id"));
        }
        data.put("logs", data.get("logs").stream().filter(log -> {
            String target=Values.text(log.get("target"));
            return !excluded.contains(target) && !target.matches("(PC|FW|SJ|HT|JC|BG|JK|XX)-.*")
                    && !Values.text(log.get("note")).contains("水表") && !Values.text(log.get("action")).contains("水表");
        }).toList());
        return new Registry(authorised.version(), data);
    }

    private static List<Map<String,Object>> withoutFields(List<Map<String,Object>> rows, String... names) {
        return rows.stream().map(row -> {
            Map<String,Object> copy = new LinkedHashMap<>(row);
            for (String name : names) copy.remove(name);
            return copy;
        }).toList();
    }

    // Each producer files one report per month. The operations role gets only the four ranking fields.
    private static List<MonthlyGeneration> monthlyGeneration(Registry registry, Registry visible, Actor actor) {
        boolean operations = "platform".equals(actor.type()) && "运维员".equals(actor.role());
        var source = operations ? registry : visible;
        var companies = visible.data().get("companies").stream()
                .filter(c -> "产废企业".equals(c.get("type")))
                .map(c -> c.get("name")).collect(java.util.stream.Collectors.toSet());
        return source.data().get("dossiers").stream()
                .filter(r -> "monthly".equals(r.get("kind")) && "已登记".equals(r.get("status")))
                .filter(r -> companies.contains(r.get("company")) && r.get("generated") instanceof Number n
                        && n.doubleValue() >= 0 && r.get("period") instanceof String && r.get("zone") instanceof String)
                .map(r -> new MonthlyGeneration((String) r.get("company"), (String) r.get("zone"),
                        (String) r.get("period"), (Number) r.get("generated"))).toList();
    }

    // A hint for an already authorised dispatcher. The dispatch command still validates
    // the selected trip, receiving company, capacity, driver and shift in its transaction.
    private static String mobilePlate(Registry registry, Actor driver, List<Map<String,Object>> vehicles,
                                      Actor dispatch, AccessPolicy.DispatchScope scope) {
        if (driver == null) return null;
        var people = registry.data().get("people").stream()
                .filter(p -> "驾驶员".equals(p.get("role")) && driver.name().equals(p.get("name"))).toList();
        if (people.size() != 1) return null;
        var person = people.getFirst();
        if (!driver.company().equals(person.get("company")) || !"正常".equals(person.get("status"))
                || Values.text(person.get("expiry")).compareTo(Values.TODAY) < 0) return null;
        var plates = vehicles.stream()
                .filter(v -> driver.name().equals(v.get("driver")) && "在线".equals(v.get("status"))
                        && Values.text(v.get("expiry")).compareTo(Values.TODAY) >= 0
                        && (dispatch == null || scope.plates().contains(v.get("plate"))))
                .map(v -> Values.text(v.get("plate"))).toList();
        return plates.size() == 1 ? plates.getFirst() : null;
    }

    public static StateResponse from(Registry registry, Actor actor, Actor dispatch, boolean demoPc, Actor mobileDriver, boolean d1) {
        var scope = AccessPolicy.dispatchScope(registry, dispatch);
        var authorised = AccessPolicy.view(registry, actor);
        var visible = d1 ? waterView(authorised) : authorised;
        // Derive from the same authorised view as /trace. No derived fields enter the write model.
        BatchTrace.describe(visible);
        var data = new LinkedHashMap<>(visible.data());
        // Compute flags on the original record after access checks. Redacting files must not reset progress.
        var reads = new java.util.HashMap<Object,Object>();
        for (var mark : authorised.data().get("messages"))
            if ("d1Read".equals(mark.get("kind")) && actor.id().equals(mark.get("ownerId"))) reads.put(mark.get("source"),mark.get("readCount"));
        var originals = new java.util.HashMap<Object,Map<String,Object>>();
        for (var row : registry.data().get("dossiers"))
            if ("pickup".equals(row.get("kind"))) originals.put(row.get("id"),row);
        data.put("dossiers",data.get("dossiers").stream().map(r -> {
            if (reads.containsKey(r.get("id"))) r.put("readCount",reads.get(r.get("id")));
            if (!"pickup".equals(r.get("kind"))) return WaterInbox.describeContract(r,actor,registry.data().get("dossiers"));
            Map<String,Object> row = new LinkedHashMap<>(r);
            row.put("evidence",Clearance.describe(registry, originals.get(r.get("id"))));
            if (TransportFeedback.manages(actor)) row.put("canManageTransport", true);
            if (scope.tasks().contains(row.get("id")) && "待调度".equals(row.get("status"))) {
                row.put("canDispatch", true);
                return WaterInbox.describe(row, dispatch);
            }
            return WaterInbox.describe(row,actor);
        }).toList());
        String asOf = java.time.LocalDateTime.now().withNano(0).toString();
        var generation = d1 ? List.<MonthlyGeneration>of() : monthlyGeneration(registry, visible, actor);
        var matrix = RegulationPolicy.catalog(visible);
        String plate = demoPc ? mobilePlate(registry, mobileDriver, data.get("vehicles"), dispatch, scope) : null;
        if (d1) {
            // Strip only view fields. Existing archive records keep their original identifiers and codes.
            data.put("sites", withoutFields(data.get("sites"), "code", "reagentGroup", "labProjects","water","samples"));
            data.put("vehicles", withoutFields(data.get("vehicles"), "codes"));
            // Keep the snapshot contract without running the laboratory forecast or exposing its samples.
            var forecast = Map.<String,Object>of("version", visible.version(), "rows", List.of(), "backtest", Map.of());
            return new StateResponse(visible.version(), Values.TODAY, data, AccountView.from(actor),
                    forecast, null, null, matrix.stream().filter(StateResponse::waterRoute).toList(),
                    asOf, generation, scope.plates(), null, plate,
                    demoPc && (!AccessPolicy.isBranch(actor) || actor.dongguanReviewer()) ? Actor.DONGGUAN : null, cn.waste.regulation.domain.D1Operations.officers(registry, actor, demoPc));
        }
        data.put("batches", data.get("batches").stream().map(b -> {
            Map<String,Object> row = new LinkedHashMap<>(b);
            row.put("evidence", Clearance.describe(visible,b));
            if (scope.tasks().contains(row.get("id"))) row.put("canDispatch", true);
            // A driver's scoped view intentionally omits the site register. Disclose only availability.
            if (demoPc && ("驾驶员".equals(actor.role()) || "运维员".equals(actor.role()))
                    && ("已派车".equals(b.get("status")) || "在途".equals(b.get("status")))) {
                row.put("canSimulateCollection", Clearance.canSimulateCollection(registry, b));
            }
            return row;
        }).toList());
        return new StateResponse(visible.version(), Values.TODAY, data, AccountView.from(actor),
                LabForecast.run(visible), WaterOutlook.run(visible), LoadOptimizer.MODEL,
                matrix, asOf, generation, scope.plates(), demoPc, plate == null ? "" : plate, null, null);
    }
}
