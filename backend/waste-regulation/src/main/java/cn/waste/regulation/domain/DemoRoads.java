package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.text;

/** Mirrors the IMS streets.svg demonstration graph. No GPS or live traffic is inferred. */
final class DemoRoads {
    record Leg(double km, double mins, List<Integer> via) {}
    private static final int[][] POINTS = {{60,237},{136,252},{263,267},{304,263},{417,216},{465,223},
        {509,238},{645,205},{688,166},{167,317},{110,323},{266,141},{188,192},{337,125},{370,146},
        {495,115},{602,111},{675,315},{461,332},{305,302},{426,291},{632,280},{181,139}};
    private static final int[][] ROADS = {{41,0,1,2,3,4,5,6,7,8},{25,10,9,1,12,13},{31,22,12,11,14,15,16,7,17},
        {19,19,3,14},{50,15,6,18,17},{16,11,2,19,20,21,7},{21,22,11}};
    static final DemoRoads DISTANCE = new DemoRoads(true);
    static final DemoRoads TIME = new DemoRoads(false);
    private final Leg[][] paths = new Leg[POINTS.length][POINTS.length];

    private DemoRoads(boolean distance) {
        for (int i=0; i<paths.length; i++) paths[i][i] = new Leg(0,0,List.of(i));
        for (int[] road : ROADS) {
            for (int i=2; i<road.length; i++) {
                int u = road[i-1], v = road[i];
                double km = Math.hypot(POINTS[u][0]-POINTS[v][0], POINTS[u][1]-POINTS[v][1]) * .034;
                paths[u][v] = new Leg(km, km*60/road[0], List.of(u,v));
                paths[v][u] = new Leg(km, km*60/road[0], List.of(v,u));
            }
        }
        for (int k=0; k<paths.length; k++) for (int i=0; i<paths.length; i++) for (int j=0; j<paths.length; j++) {
            Leg a = paths[i][k], b = paths[k][j], old = paths[i][j];
            if (a == null || b == null) continue;
            double km = a.km+b.km, mins = a.mins+b.mins;
            if (old != null && (distance ? old.km <= km : old.mins <= mins)) continue;
            var via = new ArrayList<>(a.via);
            via.addAll(b.via.subList(1,b.via.size()));
            paths[i][j] = new Leg(km, mins, List.copyOf(via));
        }
    }

    Leg leg(int from, int to) {
        if (from >= POINTS.length || to >= POINTS.length) return DongguanRoads.leg(from, to, this == DISTANCE);
        return paths[from][to];
    }

    static int point(Map<String,Object> b) {
        int[] pool = switch (text(b.get("zone"))) {
            case "东部园区" -> new int[]{4,5,6,20};
            case "北部园区" -> new int[]{11,14,13,12};
            default -> new int[]{9,1,22,2};
        };
        int hash = (text(b.get("company")) + text(b.get("site"))).codePoints().reduce(0, (h,x) -> (h*31+x)%99991);
        return DongguanRoads.point(text(b.get("company")), pool[hash%4]);
    }
}
