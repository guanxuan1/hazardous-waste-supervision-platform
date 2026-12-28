package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.Clearance;
import cn.waste.regulation.domain.RegulationPolicy;
import cn.waste.regulation.domain.WaterOutlook;
import cn.waste.regulation.domain.WaterInbox;
import cn.waste.regulation.domain.LabForecast;
import cn.waste.regulation.domain.LoadOptimizer;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.BatchTrace;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public record StateResponse(long version, String today, Map<String,List<Map<String,Object>>> data, AccountView current,
                            Map<String,Object> forecast, Map<String,Object> waterOutlook, String dispatchModel,
                            List<Map<String,Object>> matrix, String asOf, List<MonthlyGeneration> waterGeneration) {
    public record MonthlyGeneration(String company, String zone, String period, Number generated) {}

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

    public static StateResponse from(Registry registry, Actor actor) {
        var visible = AccessPolicy.view(registry, actor);
        // Derive from the same authorised view as /trace. No derived fields enter the write model.
        BatchTrace.describe(visible);
        var data = new LinkedHashMap<>(visible.data());
        data.put("dossiers",data.get("dossiers").stream().map(r -> {
            if (!"pickup".equals(r.get("kind"))) return WaterInbox.describe(r,actor);
            Map<String,Object> row = new LinkedHashMap<>(r);
            row.put("evidence",Clearance.describe(visible,r));
            return WaterInbox.describe(row,actor);
        }).toList());
        data.put("batches", data.get("batches").stream().map(b -> {
            Map<String,Object> row = new LinkedHashMap<>(b);
            row.put("evidence", Clearance.describe(visible,b));
            return row;
        }).toList());
        return new StateResponse(visible.version(), Values.TODAY, data, AccountView.from(actor),
                LabForecast.run(visible), WaterOutlook.run(visible), LoadOptimizer.MODEL,
                RegulationPolicy.catalog(visible),java.time.LocalDateTime.now().withNano(0).toString(),
                monthlyGeneration(registry, visible, actor));
    }
}
