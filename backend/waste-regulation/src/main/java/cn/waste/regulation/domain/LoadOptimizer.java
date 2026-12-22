package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;
import static cn.waste.regulation.domain.Values.*;

/** One open trip per truck. Branch-and-bound over assignments and time-feasible pickup permutations. */
public final class LoadOptimizer {
    static final String MODEL = "lab-load-1.0";
    private static final int SERVICE = 10;
    private static final Pattern SLOT = Pattern.compile("(\\d{4}-\\d{2}-\\d{2}) ([01]\\d|2[0-3]):([0-5]\\d)\\s*[-–—~至]\\s*([01]\\d|2[0-3]):([0-5]\\d)");
    private record Job(String id, String code, String slot, String destination, int start, int end,
                       long kg, long liters, int point, int target) {
        boolean compatible(Job j) {
            return code.equals(j.code) && slot.equals(j.slot) && destination.equals(j.destination);
        }
    }
    private record Truck(String plate, String driver, long kg, long liters, List<Job> busy) {}
    private record Trip(List<String> ids, List<Integer> nodes, List<String> eta, double km, double mins) {}
    private record Group(Truck truck, List<Job> jobs, Trip trip) {}
    private record Score(int vehicles, double cost, long spare) implements Comparable<Score> {
        public int compareTo(Score other) {
            int n = Integer.compare(vehicles, other.vehicles);
            if (n != 0) return n;
            int d = Double.compare(cost, other.cost);
            return d == 0 ? Long.compare(spare, other.spare) : d;
        }
    }
    private final Registry state;
    private final List<Job> jobs = new ArrayList<>();
    private final Map<Job,List<Truck>> options = new LinkedHashMap<>();
    private final Map<String,Map<String,String>> excluded = new LinkedHashMap<>();
    private final Map<List<Job>,Optional<Trip>> routes = new HashMap<>();
    private final Map<String,Group> groups = new LinkedHashMap<>();
    private List<Group> best;
    private Score score;
    private int budget;
    private boolean distance;

    private static long milli(Object n) { return decimal(n).movePointRight(3).longValueExact(); }
    private static long volume(Map<String,Object> row) {
        return text(row.get("volume")).isEmpty() ? 0 : milli(row.get("volume"));
    }

    private Job job(Map<String,Object> b) {
        String slot = text(b.get("slot"));
        var m = SLOT.matcher(slot);
        require(m.matches(), b.get("id") + " 请补齐预约日期与起止时间");
        require(validDate(m.group(1)).compareTo(TODAY) >= 0, b.get("id") + " 预约时段已过期");
        int start = Integer.parseInt(m.group(2))*60+Integer.parseInt(m.group(3));
        int end = Integer.parseInt(m.group(4))*60+Integer.parseInt(m.group(5));
        require(end > start, b.get("id") + " 请核对预约时窗");
        String destination = mandatory(b.get("destination"), "处置单位");
        var org = state.data().get("companies").stream().filter(o -> destination.equals(o.get("name"))
                && "正常".equals(o.get("status")) && "处置单位".equals(o.get("type"))).findFirst()
                .orElseThrow(() -> new RuleViolation(400, "接收单位不可用"));
        int target = switch (text(org.get("zone"))) {
            case "西部园区" -> 0;
            case "北部园区" -> 15;
            default -> 17;
        };
        return new Job(text(b.get("id")), mandatory(b.get("code"), "废物代码"), slot, destination,
                start, end, milli(mass(b.get("amount"), "申报量")), volume(b), DemoRoads.point(b), DongguanRoads.point(destination, target));
    }

    private LoadOptimizer(Registry state, List<String> ids) {
        this.state = state;
        require(!ids.isEmpty() && ids.size() <= 40 && new HashSet<>(ids).size() == ids.size(),
                "请选择 1 至 40 笔不重复的待派车任务");
        var data = state.data();
        for (String id : ids) {
            var b = data.get("batches").stream().filter(x -> id.equals(x.get("id"))).findFirst()
                    .orElseThrow(() -> new RuleViolation(404, "未找到任务 " + id));
            require("待派车".equals(b.get("status")), id + " 已不在待派车阶段", 409);
            Job j = job(b);
            jobs.add(j);
            options.put(j, new ArrayList<>());
            excluded.put(id, new TreeMap<>());
        }
        for (var v : data.get("vehicles")) {
            String plate = text(v.get("plate")), driver = text(v.get("driver"));
            var active = data.get("batches").stream().filter(b -> plate.equals(b.get("plate"))
                    && Set.of("已派车","在途").contains(b.get("status"))).toList();
            var person = data.get("people").stream().filter(p -> driver.equals(p.get("name"))
                    && "驾驶员".equals(p.get("role"))).findFirst().orElse(null);
            var busy = new ArrayList<Job>();
            boolean unavailable = active.stream().anyMatch(b -> "在途".equals(b.get("status")));
            if (!unavailable) {
                try { active.forEach(b -> busy.add(job(b))); }
                catch (RuleViolation ex) { unavailable = true; }
            }
            busy.sort(Comparator.comparing(Job::id));
            var truck = new Truck(plate, driver, milli(v.get("capacity")), volume(v), busy);
            for (var j : jobs) {
                String day = j.slot.substring(0,10);
                String reason = null;
                if (!"在线".equals(v.get("status"))) reason = "定位离线";
                else if (text(v.get("expiry")).compareTo(day) < 0) reason = "车辆资质过期";
                else if (person == null || !"正常".equals(person.get("status"))
                        || text(person.get("expiry")).compareTo(day) < 0) reason = "驾驶员档案或资质无效";
                else if (!splitCodes(text(v.get("codes"))).contains(j.code)) reason = "无该代码资质";
                else if (!BatchWorkflow.available(v, j.slot)) reason = "不在车辆可用时段";
                else if (unavailable) reason = "在途或已有时窗不可用";
                else if (busy.stream().anyMatch(b -> !j.compatible(b))) reason = "与已有任务的代码、时窗或去向冲突";
                else if (j.end-j.start < SERVICE) reason = "预约时窗短于单站作业时间";
                else reason = capacity(truck, busy, j);
                if (reason != null) excluded.get(j.id).put(plate, reason);
                else options.get(j).add(truck);
            }
        }
        jobs.sort(Comparator.comparingInt((Job j) -> options.get(j).size())
                .thenComparing(Comparator.comparingLong(Job::kg).reversed()).thenComparing(Job::id));
        options.values().forEach(list -> list.sort(Comparator.comparingLong(Truck::kg).thenComparing(Truck::plate)));
    }

    private static String capacity(Truck t, List<Job> current, Job j) {
        if (current.stream().mapToLong(Job::kg).sum()+j.kg > t.kg) return "剩余核载不足";
        long used = current.stream().mapToLong(Job::liters).sum()+j.liters;
        if (used > 0 && (t.liters == 0 || j.liters == 0 || current.stream().anyMatch(x -> x.liters == 0)))
            return "缺少配套容积数据";
        if (used > t.liters) return "剩余容积不足";
        return null;
    }

    private double cost(Trip trip) { return distance ? trip.km : trip.mins; }

    private Trip route(List<Job> jobs) {
        var key = jobs.stream().sorted(Comparator.comparing(Job::id)).toList();
        if (routes.containsKey(key)) return routes.get(key).orElse(null);
        var search = new Itinerary(key);
        search.visit(0, 0, 0);
        routes.put(key, Optional.ofNullable(search.result));
        return search.result;
    }

    private final class Itinerary {
        final DemoRoads graph = distance ? DemoRoads.DISTANCE : DemoRoads.TIME;
        final List<Job> stops;
        final boolean[] used;
        final List<Integer> path = new ArrayList<>();
        final List<String> ids = new ArrayList<>(), eta = new ArrayList<>();
        Trip result;
        Itinerary(List<Job> stops) {
            this.stops = stops;
            used = new boolean[stops.size()];
        }
        void visit(int point, double km, double elapsed) {
            if (--budget < 0 || (result != null && (distance ? km : elapsed) >= cost(result))) return;
            var first = stops.getFirst();
            if (ids.size() == stops.size()) {
                var last = graph.leg(point, first.target);
                var nodes = new ArrayList<>(path);
                nodes.addAll(last.via().subList(1,last.via().size()));
                var trip = new Trip(List.copyOf(ids), nodes, List.copyOf(eta), km+last.km(), elapsed+last.mins());
                if (result == null || cost(trip) < cost(result)) result = trip;
                return;
            }
            for (int i=0; i<stops.size() && budget>0; i++) {
                if (used[i]) continue;
                var j = stops.get(i);
                var leg = graph.leg(ids.isEmpty() ? j.point : point, j.point);
                double arrival = elapsed + leg.mins();
                if (first.start + arrival + SERVICE > first.end) continue;
                used[i] = true;
                int prefix = path.size();
                if (ids.isEmpty()) path.add(j.point);
                path.addAll(leg.via().subList(1,leg.via().size()));
                ids.add(j.id);
                eta.add(LocalTime.MIN.plusMinutes(first.start+(long)Math.ceil(arrival)).format(DateTimeFormatter.ofPattern("HH:mm")));
                visit(j.point, km+leg.km(), arrival+SERVICE);
                eta.removeLast();
                ids.removeLast();
                path.subList(prefix, path.size()).clear();
                used[i] = false;
            }
        }
    }

    private int newTrucks() {
        return (int) groups.values().stream().filter(g -> g.truck.busy.isEmpty()).count();
    }

    private void search(int index) {
        if (--budget < 0 || (score != null && newTrucks() > score.vehicles)) return;
        if (index == jobs.size()) {
            double cost = 0;
            long spare = 0;
            for (var g : groups.values()) {
                cost += cost(g.trip);
                if (!g.truck.busy.isEmpty()) cost -= cost(routes.get(g.truck.busy).orElseThrow());
                spare += g.truck.kg - g.jobs.stream().mapToLong(Job::kg).sum();
            }
            var candidate = new Score(newTrucks(), cost, spare);
            if (score == null || candidate.compareTo(score)<0) {
                score = candidate;
                best = List.copyOf(groups.values());
            }
            return;
        }
        var j = jobs.get(index);
        var choices = new ArrayList<>(options.get(j));
        choices.sort(Comparator.comparingInt(t -> groups.containsKey(t.plate) ? 0 : t.busy.isEmpty() ? 2 : 1));
        for (var t : choices) {
            if (budget <= 0) break;
            var prev = groups.get(t.plate);
            if (prev == null && t.busy.isEmpty() && score != null && newTrucks() >= score.vehicles) continue;
            var current = prev == null ? t.busy : prev.jobs;
            if (prev == null && !t.busy.isEmpty() && route(t.busy) == null) continue;
            if (!current.isEmpty() && !j.compatible(current.getFirst())) continue;
            if (capacity(t, current, j) != null) continue;
            var next = new ArrayList<>(current);
            next.add(j);
            Trip trip = route(next);
            if (trip == null) continue;
            groups.put(t.plate, new Group(t, next, trip));
            search(index+1);
            if (prev == null) groups.remove(t.plate);
            else groups.put(t.plate, prev);
        }
    }

    private Map<String,Object> solve(boolean byDistance) {
        distance = byDistance;
        routes.clear();
        budget = 50000;
        best = null;
        score = null;
        if (options.values().stream().noneMatch(List::isEmpty)) search(0);
        var result = new ArrayList<Map<String,Object>>();
        double km = 0;
        int mins = 0;
        if (best != null) for (var g : best) {
            var t = g.truck;
            var trip = g.trip;
            int total = (int)Math.ceil(trip.mins);
            long load = g.jobs.stream().mapToLong(Job::kg).sum();
            var added = trip.ids.stream().filter(id -> t.busy.stream().noneMatch(b -> b.id.equals(id))).toList();
            km += trip.km;
            mins += total;
            result.add(map("plate", t.plate, "driver", t.driver, "added", added, "order", trip.ids, "nodes", trip.nodes,
                    "eta", trip.eta, "km", round(trip.km), "mins", total, "service", SERVICE*g.jobs.size(),
                    "loadT", load/1000.0, "capacityT", t.kg/1000.0, "volumeChecked", g.jobs.getFirst().liters>0,
                    "utilizationPct", round(100.0*load/t.kg)));
        }
        return map("metric", distance ? "km" : "mins", "groups", result, "km", round(km), "mins", mins,
                "feasible", best != null, "limited", budget <= 0, "newVehicles", score == null ? null : score.vehicles,
                "incrementalCost", score == null ? null : round(score.cost));
    }

    private static double round(double v) { return Math.round(v*1000)/1000.0; }

    public static Map<String,Object> run(Registry state, List<String> ids) {
        var optimizer = new LoadOptimizer(state, ids);
        var plans = List.of(optimizer.solve(true), optimizer.solve(false));
        return map("model", MODEL, "version", state.version(), "plans", plans, "excluded", optimizer.excluded,
                "candidates", optimizer.jobs.stream().map(j -> map("id", j.id, "code", j.code, "slot", j.slot,
                        "destination", j.destination, "amount", j.kg/1000.0, "plates",
                        optimizer.options.get(j).stream().map(Truck::plate).toList())).toList());
    }
}
