package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import java.util.regex.Pattern;
import static cn.waste.regulation.domain.DispatchCriteria.*;
import static cn.waste.regulation.domain.Values.*;

/** One open trip per truck. Branch-and-bound over assignments and time-feasible pickup permutations. */
public final class LoadOptimizer {
    public static final String MODEL = "lab-load-2.2";
    private static final int SEARCH_LIMIT = 50_000;
    static final Pattern SLOT = Pattern.compile("(\\d{4}-\\d{2}-\\d{2}) ([01]\\d|2[0-3]):([0-5]\\d)\\s*[-–—~至]\\s*([01]\\d|2[0-3]):([0-5]\\d)");
    private record Job(String id, String code, String slot, String destination, int start, int end,
                       long kg, long liters, int point, int target, ServiceTimes.Estimate estimate) {
        int service() { return estimate.minutes(); }
        boolean compatible(Job j) {
            return code.equals(j.code) && slot.equals(j.slot) && destination.equals(j.destination);
        }
    }
    private record Truck(String plate, String driver, long kg, long liters, List<Job> busy, Map<String,Integer> duty) {
        int used(Job job) { return duty.getOrDefault(job.slot.substring(0, 10), 0); }
    }
    private record Trip(List<String> ids, List<Integer> nodes, List<String> eta, double km, double mins,
                        double pickupMinutes, String routeMetric) {}
    private record Group(Truck truck, List<Job> jobs, Trip trip) {
        long load() { return jobs.stream().mapToLong(Job::kg).sum(); }
        int minutes() { return (int)Math.ceil(trip.mins); }
        int duty() { return truck.used(jobs.getFirst()) + minutes(); }
        int finish() { return jobs.getFirst().start + minutes(); }
        String completion() { return jobs.getFirst().slot.substring(0, 10) + " " + clock(finish()); }
    }
    private record Block(String key, String reason) {}
    private record Score(int vehicles, double cost, long spare) implements Comparable<Score> {
        public int compareTo(Score other) {
            int n = Integer.compare(vehicles, other.vehicles);
            if (n != 0) return n;
            int d = Double.compare(cost, other.cost);
            return d == 0 ? Long.compare(spare, other.spare) : d;
        }
    }
    private final Registry state;
    private final ServiceTimes serviceTimes;
    private final DispatchCriteria criteria;
    private final List<String> selection;
    private final List<Job> jobs = new ArrayList<>();
    private final Map<Job,List<Truck>> options = new LinkedHashMap<>();
    private final Map<String,Map<String,String>> excluded = new LinkedHashMap<>();
    private final Map<String,Map<String,Object>> candidates = new LinkedHashMap<>();
    private final List<Map<String,Object>> vehicles = new ArrayList<>();
    private final Map<String,String> blocked = new LinkedHashMap<>();
    private final Map<String,String> failures = new LinkedHashMap<>();
    private String excludedPlate = "";
    private record RouteKey(List<Job> jobs, int allowance) {}
    private final Map<RouteKey,Optional<Trip>> routes = new HashMap<>();
    private final Map<String,Group> groups = new LinkedHashMap<>();
    private List<Group> best;
    private Score score;
    private List<Group> balanced;
    private Score balancedScore;
    private int budget;
    private boolean distance;

    private static long milli(Object n) { return decimal(n).movePointRight(3).longValueExact(); }
    private static long volume(Map<String,Object> row) {
        return text(row.get("volume")).isEmpty() ? 0 : milli(row.get("volume"));
    }

    static String normalizeSlot(Object value) {
        String slot = text(value);
        var m = SLOT.matcher(slot);
        return m.matches() ? m.group(1) + " " + m.group(2) + ":" + m.group(3)
                + "–" + m.group(4) + ":" + m.group(5) : slot;
    }

    record Window(String slot, int start, int end) {}

    static Window window(Object value, String prefix) {
        String slot = normalizeSlot(value);
        var m = SLOT.matcher(slot);
        require(m.matches(), prefix + "请补齐预约日期与起止时间");
        require(validDate(m.group(1)).compareTo(TODAY) >= 0, prefix + "预约日期不能早于样本日");
        int start = Integer.parseInt(m.group(2))*60+Integer.parseInt(m.group(3));
        int end = Integer.parseInt(m.group(4))*60+Integer.parseInt(m.group(5));
        require(end - start >= ServiceTimes.MINIMUM, prefix + "预约时段须按先后顺序填写，至少 " + ServiceTimes.MINIMUM + " 分钟");
        return new Window(slot, start, end);
    }

    private Job job(Map<String,Object> b) {
        var window = window(b.get("slot"), b.get("id") + " ");
        String destination = mandatory(b.get("destination"), "处置单位");
        var org = state.data().get("companies").stream().filter(o -> destination.equals(o.get("name"))
                && "正常".equals(o.get("status")) && "处置单位".equals(o.get("type"))).findFirst()
                .orElseThrow(() -> new RuleViolation(400, "接收单位不可用"));
        int target = switch (text(org.get("zone"))) {
            case "西部园区" -> 0;
            case "北部园区" -> 15;
            default -> 17;
        };
        int point = DemoRoads.point(b), dest = DongguanRoads.point(destination, target);
        require((point < 23) == (dest < 23), "该企业缺少东莞模拟点位，不能混用两套路网");
        String code = mandatory(b.get("code"), "废物代码");
        long kg = milli(mass(b.get("amount"), "申报量"));
        long reserved = b.get("handover") == null ? kg : milli(b.get("handover"));
        return new Job(text(b.get("id")), code, window.slot, destination, window.start, window.end, reserved,
                volume(b), point, dest, serviceTimes.estimate(code, kg));
    }

    private LoadOptimizer(Registry state, List<String> ids, DispatchCriteria criteria) {
        this.state = state;
        this.criteria = criteria;
        selection = ids;
        serviceTimes = new ServiceTimes(state.data().get("batches"));
    }

    private LoadOptimizer(Registry state, List<String> ids, DispatchCriteria criteria, boolean existing) {
        this(state, ids, criteria);
        require(!ids.isEmpty() && ids.size() <= 40 && new HashSet<>(ids).size() == ids.size(),
                "请选择 1 至 40 笔不重复的待派车任务");
        var data = state.data();
        for (String id : ids) {
            var b = data.get("batches").stream().filter(x -> id.equals(x.get("id"))).findFirst()
                    .orElseThrow(() -> new RuleViolation(404, "未找到任务 " + id));
            require((existing ? "已派车" : "待派车").equals(b.get("status")), id + " 当前状态不可调度", 409);
            Clearance.requireReady(state,b);
            if (existing && criteria.plate().isEmpty()) excludedPlate = text(b.get("plate"));
            excluded.put(id, new TreeMap<>());
            candidates.put(id, map("id", id, "code", b.get("code"), "slot", b.get("slot"),
                    "destination", b.get("destination"), "amount", b.get("amount"), "plates", List.of()));
            try {
                Job j = job(b);
                candidates.get(id).put("serviceEstimate", j.estimate.describe(id));
                jobs.add(j);
                options.put(j, new ArrayList<>());
            } catch (RuleViolation ex) {
                String reason = ex.getMessage();
                candidates.get(id).put("reason", reason);
                blocked.putIfAbsent(reason.contains("路网") || reason.contains("单位") ? "qualification" : "window", reason);
                for (var vehicle : data.get("vehicles")) excluded.get(id).put(text(vehicle.get("plate")), reason);
            }
        }
        var denials = new HashMap<String,List<Block>>();
        var enabled = new HashSet<String>();
        for (var waste : data.get("wastes")) {
            if ("启用".equals(waste.get("status"))) enabled.add(text(waste.get("code")));
        }
        for (var v : data.get("vehicles")) {
            String plate = text(v.get("plate")), driver = text(v.get("driver"));
            var active = DispatchTrip.open(data.get("batches"), plate).stream()
                    .filter(b -> !ids.contains(b.get("id"))).toList();
            var people = data.get("people").stream().filter(p -> driver.equals(p.get("name"))
                    && "驾驶员".equals(p.get("role"))).toList();
            var person = people.size() == 1 ? people.getFirst() : null;
            boolean doubleBooked = data.get("batches").stream().anyMatch(b -> driver.equals(b.get("driver"))
                    && !ids.contains(b.get("id")) && !plate.equals(b.get("plate"))
                    && Set.of("已派车", "在途").contains(b.get("status")));
            var busy = new ArrayList<Job>();
            boolean unavailable = active.stream().anyMatch(DispatchTrip::started);
            if (!unavailable) {
                try { active.forEach(b -> busy.add(job(b))); }
                catch (RuleViolation ex) { unavailable = true; }
            }
            var truck = new Truck(plate, driver, milli(v.get("capacity")), volume(v), busy,
                    completedMinutes(data.get("batches"), driver));
            long reserved = active.stream().mapToLong(b -> milli(b.get("handover") == null ?
                    b.get("amount") : b.get("handover"))).sum();
            vehicles.add(map("plate", plate, "remainingT", (truck.kg - reserved)/1000.0,
                    "driverMinutes", truck.duty.getOrDefault(TODAY, 0), "busy", !active.isEmpty()));
            for (var j : jobs) {
                String day = j.slot.substring(0,10);
                Block block = null;
                if (!"在线".equals(v.get("status"))) block = new Block("qualification", "定位离线");
                else if (text(v.get("expiry")).compareTo(day) < 0) block = new Block("qualification",
                        text(v.get("expiry")).isEmpty() ? "车辆资质待核验" : "车辆资质过期");
                else if (person == null || text(person.get("expiry")).isEmpty())
                    block = new Block("qualification", "驾驶员档案或资质待核验");
                else if (!"正常".equals(person.get("status")) || text(person.get("expiry")).compareTo(day) < 0)
                    block = new Block("qualification", "驾驶员档案或资质无效");
                else if (!enabled.contains(j.code)) block = new Block("category", "危废代码不存在或已停用");
                else if (!splitCodes(text(v.get("codes"))).contains(j.code))
                    block = new Block("category", "无该代码资质");
                else if (!BatchWorkflow.available(v, j.slot)) block = new Block("window", "不在车辆可用时段");
                else if (unavailable) block = new Block("window", "车辆已到达、在途或已有时窗不可用");
                else if (doubleBooked) block = new Block("hours", "司机已在其他车辆执行任务");
                else if (truck.used(j) + j.service() + DemoRoads.TIME.leg(j.point, j.target).mins() > SHIFT_MINUTES)
                    block = new Block("hours", "司机当日剩余工时不足");
                else block = compatible(truck, busy, j);
                if (block == null) options.get(j).add(truck);
                else {
                    excluded.get(j.id).put(plate, block.reason);
                    if (selected(plate)) denials.computeIfAbsent(j.id, k -> new ArrayList<>()).add(block);
                }
            }
        }
        jobs.sort(Comparator.comparingInt((Job j) -> options.get(j).size())
                .thenComparing(Comparator.comparingLong(Job::kg).reversed()).thenComparing(Job::id));
        options.values().forEach(list -> list.sort(Comparator.comparingLong(Truck::kg).thenComparing(Truck::plate)));
        for (var j : jobs) {
            var plates = options.get(j).stream().map(Truck::plate).toList();
            candidates.get(j.id).put("plates", plates);
            if (plates.stream().anyMatch(this::selected)) continue;
            var issues = denials.getOrDefault(j.id, List.of());
            if (issues.isEmpty()) blocked.putIfAbsent("qualification", j.id + " 未找到可见车辆档案");
            for (var issue : issues) blocked.putIfAbsent(issue.key, j.id + " " + issue.reason);
        }
    }

    private boolean selected(String plate) {
        return !plate.equals(excludedPlate) && (criteria.plate().isEmpty() || plate.equals(criteria.plate()));
    }

    private static Block compatible(Truck t, List<Job> current, Job j) {
        if (current.stream().anyMatch(b -> !b.code.equals(j.code))) return new Block("category", "同车危废代码不一致");
        if (current.stream().anyMatch(b -> !j.compatible(b))) return new Block("window", "同车时窗或去向冲突");
        int service = j.service() + current.stream().mapToInt(Job::service).sum();
        if (j.end-j.start < service) return new Block("window", "预约时窗不足以完成 " + service + " 分钟站点作业");
        if (t.used(j) + service > SHIFT_MINUTES) return new Block("hours", "司机工时不足以完成站点作业");
        if (current.stream().mapToLong(Job::kg).sum()+j.kg > t.kg) return new Block("capacity", "剩余核载不足");
        long used = current.stream().mapToLong(Job::liters).sum()+j.liters;
        if (used > 0 && (t.liters == 0 || j.liters == 0 || current.stream().anyMatch(x -> x.liters == 0)))
            return new Block("capacity", "缺少配套容积数据");
        if (used > t.liters) return new Block("capacity", "剩余容积不足");
        return null;
    }

    private double cost(Trip trip) { return distance ? trip.km : trip.mins; }

    private Trip route(Truck truck, List<Job> jobs) {
        // Stable sort keeps existing stops in their confirmed order before ordered additions.
        Comparator<Job> order = criteria.ordered()
                ? Comparator.comparingInt((Job j) -> selection.indexOf(j.id))
                : Comparator.comparing(Job::id);
        var key = new RouteKey(jobs.stream().sorted(order).toList(), SHIFT_MINUTES - truck.used(jobs.getFirst()));
        if (routes.containsKey(key)) return routes.get(key).orElse(null);
        var search = new Itinerary(key.jobs, key.allowance);
        search.visit(0, 0, 0);
        routes.put(key, Optional.ofNullable(search.result));
        return search.result;
    }

    private final class Itinerary {
        final DemoRoads graph = distance ? DemoRoads.DISTANCE : DemoRoads.TIME;
        final List<Job> stops;
        final int allowance;
        final boolean[] used;
        final List<Integer> path = new ArrayList<>();
        final List<String> ids = new ArrayList<>(), eta = new ArrayList<>();
        Trip result;
        Itinerary(List<Job> stops, int allowance) {
            this.stops = stops;
            this.allowance = allowance;
            used = new boolean[stops.size()];
        }
        void visit(int point, double km, double elapsed) {
            if (--budget < 0 || (result != null && (distance ? km : elapsed) >= cost(result))) return;
            var first = stops.getFirst();
            if (ids.size() == stops.size()) {
                var last = graph.leg(point, first.target);
                if (elapsed + last.mins() > allowance || first.start + Math.ceil(elapsed + last.mins()) >= 1440) {
                    failures.putIfAbsent("hours", "司机工时超出当日模拟班次，含至处置点行程");
                    return;
                }
                var nodes = new ArrayList<>(path);
                nodes.addAll(last.via().subList(1,last.via().size()));
                var trip = new Trip(List.copyOf(ids), nodes, List.copyOf(eta), km+last.km(), elapsed+last.mins(),
                        elapsed, distance ? "km" : "mins");
                if (result == null || cost(trip) < cost(result)) result = trip;
                return;
            }
            for (int i=0; i<stops.size() && budget>0; i++) {
                if (used[i] || (criteria.ordered() && i != ids.size())) continue;
                var j = stops.get(i);
                var leg = graph.leg(ids.isEmpty() ? j.point : point, j.point);
                double arrival = elapsed + leg.mins();
                if (first.start + arrival + j.service() > first.end) {
                    failures.putIfAbsent("window", j.id + " 预计作业超出预约时间窗口");
                    continue;
                }
                used[i] = true;
                int prefix = path.size();
                if (ids.isEmpty()) path.add(j.point);
                path.addAll(leg.via().subList(1,leg.via().size()));
                ids.add(j.id);
                eta.add(clock(first.start + (long)Math.ceil(arrival)));
                visit(j.point, km+leg.km(), arrival+j.service());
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
                if (!g.truck.busy.isEmpty()) cost -= cost(route(g.truck, g.truck.busy));
                spare += g.truck.kg - g.load();
            }
            var candidate = new Score(newTrucks(), cost, spare);
            if (score == null || candidate.compareTo(score)<0) {
                score = candidate;
                best = List.copyOf(groups.values());
            }
            // Rank complete, feasible assignments from both road matrices. Hard constraints never earn points.
            var weighted = new Score(newTrucks(), -criteria.score(scores(groups.values())), spare);
            if (balancedScore == null || weighted.compareTo(balancedScore) < 0) {
                balancedScore = weighted;
                balanced = List.copyOf(groups.values());
            }
            return;
        }
        var j = jobs.get(index);
        var choices = new ArrayList<>(options.get(j));
        choices.sort(Comparator.comparingInt(t -> groups.containsKey(t.plate) ? 0 : t.busy.isEmpty() ? 2 : 1));
        for (var t : choices) {
            if (budget <= 0) break;
            if (!selected(t.plate)) continue;
            var prev = groups.get(t.plate);
            if (prev == null && t.busy.isEmpty() && score != null && newTrucks() >= score.vehicles) continue;
            var current = prev == null ? t.busy : prev.jobs;
            if (prev == null && groups.values().stream().anyMatch(g -> g.truck.driver.equals(t.driver))) {
                failures.putIfAbsent("hours", "同一司机不能同时执行多辆车的任务");
                continue;
            }
            if (prev == null && !t.busy.isEmpty() && route(t, t.busy) == null) continue;
            var conflict = compatible(t, current, j);
            if (conflict != null) {
                failures.putIfAbsent(conflict.key, j.id + " " + t.plate + " " + conflict.reason);
                continue;
            }
            var next = new ArrayList<>(current);
            next.add(j);
            Trip trip = route(t, next);
            if (trip == null) continue;
            groups.put(t.plate, new Group(t, next, trip));
            search(index+1);
            if (prev == null) groups.remove(t.plate);
            else groups.put(t.plate, prev);
        }
    }

    // Demonstration cost and route risk are relative indices, not quoted prices or live restrictions.
    private static List<Double> scores(Collection<Group> groups) {
        double km = 0, window = 100, load = 0, capacity = 0, minutes = 0;
        int jobs = 0, segments = 0;
        for (var g : groups) {
            var first = g.jobs.getFirst();
            km += g.trip.km;
            minutes += g.minutes();
            load += g.load();
            capacity += g.truck.kg;
            window = Math.min(window, 100 * (1 - g.trip.pickupMinutes / (first.end - first.start)));
            jobs += g.jobs.size();
            segments += Math.max(0, g.trip.nodes.size() - 1);
        }
        double cost = 30 * groups.size() + km * 2 + minutes;
        return List.of(100 / (1 + km / (50 * jobs)), window, 100 * load / capacity,
                100 / (1 + cost / (180 * jobs)), 100 / (1 + segments / (20.0 * jobs)));
    }

    // A mixed plan can use the time matrix for one truck and the distance matrix for another.
    // Keep the assignment fixed and accept only an already validated route for the exact same load.
    private void blend(List<Group> alternative) {
        if (balanced == null || alternative == null) return;
        var trial = new ArrayList<>(balanced);
        for (int i = 0; i < trial.size(); i++) {
            var current = trial.get(i);
            var other = alternative.stream().filter(g -> g.truck.equals(current.truck)
                    && g.jobs.equals(current.jobs) && !g.trip.equals(current.trip)).findFirst();
            if (other.isEmpty()) continue;
            trial.set(i, other.get());
            double cost = -criteria.score(scores(trial));
            if (cost < balancedScore.cost) {
                balancedScore = new Score(balancedScore.vehicles, cost, balancedScore.spare);
                balanced = List.copyOf(trial);
            } else trial.set(i, current);
        }
    }

    private Map<String,Object> solve(boolean byDistance) {
        distance = byDistance;
        routes.clear();
        failures.clear();
        failures.putAll(blocked);
        budget = SEARCH_LIMIT;
        best = null;
        score = null;
        if (blocked.isEmpty()) search(0);
        return summary(distance ? "km" : "mins", best, score, budget <= 0);
    }

    private static Map<String,Object> tripDetails(Group g, List<String> added) {
        var t = g.truck;
        var trip = g.trip;
        int total = g.minutes(), onsite = g.jobs.stream().mapToInt(Job::service).sum();
        var breakdown = trip.ids.stream().map(id -> g.jobs.stream().filter(j -> j.id.equals(id))
                .findFirst().orElseThrow().estimate.describe(id)).toList();
        long load = g.load();
        return map("plate", t.plate, "driver", t.driver, "added", added, "order", trip.ids, "nodes", trip.nodes,
                "eta", trip.eta, "km", round(trip.km), "mins", total, "service", onsite,
                "drivingMinutes", total - onsite, "serviceBreakdown", breakdown,
                "loadT", load/1000.0, "capacityT", t.kg/1000.0, "volumeChecked", g.jobs.getFirst().liters>0,
                "routeMetric", trip.routeMetric, "finish", clock(g.finish()), "finishAt", g.completion(),
                "remainingT", (t.kg - load)/1000.0, "driverMinutes", g.duty(),
                "utilizationPct", round(100.0*load/t.kg));
    }

    private Map<String,Object> summary(String metric, List<Group> solution, Score ranking, boolean limited) {
        boolean feasible = solution != null;
        var result = new ArrayList<Map<String,Object>>();
        double km = 0;
        int mins = 0;
        int service = 0;
        int duty = 0;
        String finish = "";
        if (feasible) for (var g : solution) {
            var trip = g.trip;
            var added = trip.ids.stream().filter(selection::contains).toList();
            km += trip.km;
            mins += g.minutes();
            service += g.jobs.stream().mapToInt(Job::service).sum();
            duty = Math.max(duty, g.duty());
            if (finish.compareTo(g.completion()) < 0) finish = g.completion();
            result.add(tripDetails(g, added));
        }
        if (!feasible && failures.isEmpty()) failures.put("capacity", limited
                ? "搜索达到上限，请减少任务后重算" : "可用车辆不足，无法覆盖全部任务");
        var checks = List.of(
                check("qualification", "车辆资质", "车辆在线，车辆及司机资质在预约日有效", feasible, failures),
                check("capacity", "车辆运力", result.stream().allMatch(g -> Boolean.TRUE.equals(g.get("volumeChecked")))
                        ? "已核累计载重、容积" : "已核累计载重，未填体积的车次容积未核", feasible, failures),
                check("category", "危废类别", "承运代码、同车类别及接收单位一致", feasible, failures),
                check("window", "预约时间窗口", "窗口内完成取运，逐批作业合计 " + service + " 分钟", feasible, failures),
                check("hours", "司机工时", "模拟班次，最长 " + duty + " / " + SHIFT_MINUTES + " 分钟", feasible, failures),
                check("route", "路线限制", "模拟路网，真实限行与绕行待接入", feasible, failures));
        List<Double> components = feasible ? scores(solution) : List.of();
        var reasons = feasible ? List.of("已匹配 " + result.size() + " 辆车，全部硬性约束通过",
                "按预约窗口取运，预计 " + finish + " 完成",
                switch (metric) {
                    case "km" -> "模拟路网按增量里程优先，含至处置点行程";
                    case "mins" -> "模拟路网按增量用时优先，含至处置点行程";
                    default -> "按五项权重比较可行配载，逐车核对模拟里程与用时路线";
                },
                "真实限行与绕行待接入，出发前请复核") : List.copyOf(failures.values());
        return map("metric", metric, "groups", result, "km", round(km), "mins", mins,
                "service", service, "drivingMinutes", mins - service,
                "feasible", feasible, "limited", limited, "newVehicles", feasible ? ranking.vehicles : null,
                "finish", feasible ? finish.substring(11) : "", "finishAt", finish,
                "utilizationPct", feasible ? round(components.get(2)) : 0,
                "reasons", reasons, "checks", checks,
                "scores", components.stream().map(LoadOptimizer::round).toList(),
                "score", feasible ? round(criteria.score(components)) : null,
                "incrementalCost", feasible && !metric.equals("balanced") ? round(ranking.cost) : null);
    }

    private static double round(double v) { return Math.round(v*1000)/1000.0; }

    public static Map<String,Object> run(Registry state, List<String> ids) {
        return run(state, ids, Map.of());
    }

    public static Map<String,Object> run(Registry state, List<String> ids, Map<String,Object> options) {
        return compare(state, ids, DispatchCriteria.parse(options), false);
    }

    static Map<String,Object> compare(Registry state, List<String> ids, DispatchCriteria criteria, boolean existing) {
        return new LoadOptimizer(state, ids, criteria, existing).compare();
    }

    private Map<String,Object> compare() {
        var a = solve(true);
        var distanceGroups = best;
        var b = solve(false);
        blend(distanceGroups);
        blend(best);
        var c = summary("balanced", balanced, balancedScore,
                Boolean.TRUE.equals(a.get("limited")) || Boolean.TRUE.equals(b.get("limited")));
        return map("model", MODEL, "version", state.version(), "plans", List.of(a,b,c),
                "weights", criteria.weights(), "plate", criteria.plate(), "ordered", criteria.ordered(),
                "excluded", excluded, "vehicles", vehicles,
                "candidates", List.copyOf(candidates.values()));
    }

    /** Check each plate independently, including the full itinerary and completed duty. */
    public static Map<String,Object> manualOptions(Registry state, String id) {
        var row = state.data().get("batches").stream().filter(b -> id.equals(b.get("id"))).findFirst()
                .orElseThrow(() -> new RuleViolation(404, "未找到任务"));
        boolean existing = "已派车".equals(row.get("status"));
        var solver = new LoadOptimizer(state, List.of(id), DEFAULT, existing);
        var result = solver.compare();
        var plans = history(result,"plans");
        var preferred = DispatchPlan.recommend(result);
        String metric = text(row.get("routeMetric"));
        if (metric.isEmpty() && preferred != null)
            metric = text(history(preferred,"groups").getFirst().get("routeMetric"));
        solver.distance = !"mins".equals(metric);
        if (!text(row.get("routeMetric")).isEmpty()) preferred = plans.get(solver.distance ? 0 : 1);
        String recommended = preferred == null || !Boolean.TRUE.equals(preferred.get("feasible")) ? ""
                : text(history(preferred, "groups").getFirst().get("plate"));
        var choices = new LinkedHashMap<String,Object>();
        var excluded = solver.excluded.get(id);
        solver.routes.clear();
        for (var j : solver.jobs) for (var t : solver.options.get(j)) {
            if (!solver.selected(t.plate)) continue;
            solver.failures.clear();
            solver.budget = SEARCH_LIMIT;
            var tasks = new ArrayList<>(t.busy);
            tasks.add(j);
            var trip = t.busy.isEmpty() || solver.route(t, t.busy) != null ? solver.route(t, tasks) : null;
            if (trip == null) {
                excluded.put(t.plate, solver.failures.values().stream().findFirst().orElse("站序计算未完成，请重新试算"));
            } else {
                choices.put(t.plate, map("order",trip.ids, "eta",trip.eta, "km",round(trip.km),
                        "mins",(int)Math.ceil(trip.mins), "metric",trip.routeMetric, "nodes",trip.nodes,
                        "service", tasks.stream().mapToInt(Job::service).sum()));
            }
        }
        return map("id", id, "version", state.version(), "model", MODEL, "recommended", recommended,
                "choices", choices, "excluded", excluded);
    }

    /** Removing a stop keeps the old truck's order, including any stops already visited.
     * No new job is added here, so an offline old truck must still be able to release a load. */
    static Map<String,Object> remaining(Registry state, List<Map<String,Object>> members) {
        var first = members.getFirst();
        String plate = text(first.get("plate")), driver = text(first.get("driver"));
        var ids = members.stream().map(b -> text(b.get("id"))).toList();
        var v = state.data().get("vehicles").stream().filter(t -> plate.equals(t.get("plate"))).findFirst()
                .orElseThrow(() -> new RuleViolation(409, "找不到原车档案"));
        var solver = new LoadOptimizer(state, ids, new DispatchCriteria(plate, true, DEFAULT.weights()));
        solver.budget = SEARCH_LIMIT;
        solver.distance = !"mins".equals(first.get("routeMetric"));
        var jobs = members.stream().map(solver::job).toList();
        var truck = new Truck(plate, driver, milli(v.get("capacity")), volume(v), jobs,
                completedMinutes(state.data().get("batches"), driver));
        var trip = solver.route(truck, jobs);
        require(trip != null, "原车剩余任务无法按原站序完成，请复核预约与工时", 409);
        return tripDetails(new Group(truck, jobs, trip), List.of());
    }

    /** The legacy manual assignment commands must not bypass duty, timing or eligibility checks. */
    static Map<String,Object> manual(Registry state, Map<String,Object> row, String plate) {
        var criteria = DispatchCriteria.parse(map("plate", plate));
        var optimizer = new LoadOptimizer(state, List.of(text(row.get("id"))), criteria,
                "已派车".equals(row.get("status")));
        var plan = optimizer.solve(!"mins".equals(row.get("routeMetric")));
        if (!Boolean.TRUE.equals(plan.get("feasible"))) {
            throw new RuleViolation(409, String.join("、", optimizer.failures.values()));
        }
        return history(plan, "groups").getFirst();
    }
}
