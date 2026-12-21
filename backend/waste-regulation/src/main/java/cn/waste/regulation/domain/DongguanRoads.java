package cn.waste.regulation.domain;

import tools.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.*;

/** Precomputed undirected road paths shared by the optimizer and the map. */
final class DongguanRoads {
    private static final int OFFSET = 23;
    private static final Map<String,Integer> ids = new HashMap<>();
    private static final List<DemoRoads.Leg> distance = new ArrayList<>(), time = new ArrayList<>();

    static {
        try (var stream = Objects.requireNonNull(DongguanRoads.class.getResourceAsStream("/demo/dongguan-routes.json"))) {
            var tree = new ObjectMapper().readTree(stream);
            for (var p : tree.get("places")) ids.put(p.get("name").asString(), OFFSET + ids.size());
            for (String metric : List.of("km", "mins")) {
                for (var leg : tree.get(metric)) {
                    var via = new ArrayList<Integer>();
                    for (var n : leg.get(2)) via.add(n.asInt());
                    (metric.equals("km") ? distance : time).add(
                        new DemoRoads.Leg(leg.get(0).asDouble(), leg.get(1).asDouble(), List.copyOf(via)));
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("无法读取东莞测试路网", e);
        }
    }

    static int point(String name, int fallback) { return ids.getOrDefault(name, fallback); }

    static DemoRoads.Leg leg(int from, int to, boolean byDistance) {
        if (from == to) return new DemoRoads.Leg(0, 0, List.of(from));
        int high = Math.max(from, to) - OFFSET, low = Math.min(from, to) - OFFSET;
        Values.require(low >= 0, "该企业缺少东莞模拟点位，不能混用两套路网");
        var leg = (byDistance ? distance : time).get(high * (high - 1) / 2 + low);
        return from < to ? leg : new DemoRoads.Leg(leg.km(), leg.mins(), leg.via().reversed());
    }
}
