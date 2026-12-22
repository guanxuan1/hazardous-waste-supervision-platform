package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Rolling pickup-rate estimator. A receipt is a proxy for production between two collections. */
public final class LabForecast {
    private static final String MODEL = "pickup-rate-1.0";
    private static final double DECAY = 0.75;
    private final Registry state;
    private final LocalDate end;
    private final List<Series> series;
    private final double levelLimit;
    private final Map<String,Map<String,Object>> projects = new HashMap<>();

    private record Series(Map<String,Object> site, List<Map<String,Object>> history,
                          TreeMap<LocalDate,Double> days, Double rate, double baseline) {
        String id() { return text(site.get("id")); }
    }
    private record Peer(Series site, double score) {}

    private LabForecast(Registry state, LocalDate end) {
        this.state = state;
        this.end = end;
        for (var p : state.data().get("dossiers")) {
            if ("project".equals(p.get("kind"))) projects.merge(text(p.get("source")), p,
                    (a,b) -> value(a, "revision") > value(b, "revision") ? a : b);
        }
        series = state.data().get("sites").stream().filter(s -> "正常".equals(s.get("status")))
                .map(this::seriesFor).toList();
        levelLimit = state.data().get("rules").stream().filter(r -> LEVEL_RULE.equals(r.get("id"))
                && "启用".equals(r.get("status"))).mapToDouble(r -> value(r, "value")).findFirst().orElse(101);
    }

    private static double value(Map<String,Object> row, String field) {
        return decimal(row.get(field)).doubleValue();
    }

    private static double round(double n) { return Math.round(n * 1000) / 1000.0; }

    private static boolean belongs(Map<String,Object> s, Map<String,Object> b) {
        return Objects.equals(s.get("company"), b.get("company")) && Objects.equals(s.get("name"), b.get("site"))
                && Objects.equals(s.get("code"), b.get("code"));
    }

    private Series seriesFor(Map<String,Object> site) {
        var days = new TreeMap<LocalDate,Double>();
        var history = new ArrayList<Map<String,Object>>();
        for (var b : state.data().get("batches")) {
            if (!belongs(site, b) || b.get("received") == null
                    || !Set.of("已签收", "已处置").contains(b.get("status"))) continue;
            LocalDate day = LocalDate.parse(text(b.getOrDefault("receivedDay", b.get("date"))));
            if (day.isAfter(end) || day.isBefore(end.minusDays(27))) continue;
            double tons = value(b, "received");
            if (tons <= 0) continue;
            days.merge(day, tons, Double::sum);
            history.add(map("id", b.get("id"), "date", day.toString(), "received", tons));
        }
        double baseline = days.values().stream().mapToDouble(Double::doubleValue).sum() / 4;
        // The first load may have accumulated before the window. It only anchors the first interval.
        double quantity = 0, duration = 0;
        LocalDate previous = null;
        for (var entry : days.entrySet()) {
            if (previous != null) {
                quantity = DECAY * quantity + entry.getValue();
                duration = DECAY * duration + ChronoUnit.DAYS.between(previous, entry.getKey());
            }
            previous = entry.getKey();
        }
        Double rate = days.size() >= 3 && !days.lastKey().isBefore(end.minusDays(13))
                ? 7 * quantity / duration : null;
        return new Series(site, history, days, rate, baseline);
    }

    private Map<String,Object> project(Series site) {
        return projects.getOrDefault(site.id(), Map.of());
    }

    private double similarity(Series a, Series b) {
        double x = value(a.site, "capacity"), y = value(b.site, "capacity");
        double size = Math.max(x, y) > 0 ? Math.min(x, y) / Math.max(x, y) : 0;
        String type = text(project(a).get("experiment"));
        double match = !type.isEmpty() && type.equals(project(b).get("experiment")) ? 1 : 0;
        return .65 * size + .25 * match + (Objects.equals(a.site.get("zone"), b.site.get("zone")) ? .1 : 0);
    }

    private List<Peer> neighbors(Series own) {
        if (own.rate != null) return List.of();
        return series.stream().filter(p -> p.rate != null && p.site.get("code").equals(own.site.get("code")))
                .map(p -> new Peer(p, similarity(own, p))).filter(p -> p.score > 0)
                .sorted(Comparator.comparingDouble(Peer::score).reversed().thenComparing(p -> p.site.id()))
                .limit(3).toList();
    }

    private static Double predict(Series own, List<Peer> peers) {
        if (own.rate != null) return own.rate;
        if (peers.isEmpty()) return null;
        return peers.stream().mapToDouble(p -> p.score * p.site.rate).sum()
                / peers.stream().mapToDouble(Peer::score).sum();
    }

    private Map<String,Object> row(Series own) {
        var s = own.site;
        var peers = neighbors(own);
        Double week = predict(own, peers);
        var pending = state.data().get("batches").stream().filter(b -> belongs(s, b)
                && Set.of("待派车","已批准").contains(b.get("status"))).toList();
        double qty = pending.stream().mapToDouble(b -> value(b,"amount")).sum();
        double maximum = state.data().get("vehicles").stream()
                .filter(v -> "在线".equals(v.get("status")) && text(v.get("expiry")).compareTo(end.toString()) >= 0
                        && splitCodes(text(v.get("codes"))).contains(s.get("code"))
                        && state.data().get("people").stream().anyMatch(p -> "驾驶员".equals(p.get("role"))
                            && "正常".equals(p.get("status")) && p.get("name").equals(v.get("driver"))
                            && text(p.get("expiry")).compareTo(end.toString()) >= 0))
                .mapToDouble(v -> value(v, "capacity")).max().orElse(0);
        double demand = Math.max(week == null ? 0 : week, qty);
        boolean urgent = value(s, "level") >= levelLimit;
        var loads = new ArrayList<>(own.days.values());
        if (!peers.isEmpty()) {
            loads.clear();
            for (var p : peers) loads.addAll(p.site.days.values());
        }
        Collections.sort(loads);
        double typical = loads.isEmpty() ? maximum : loads.get(loads.size()/2);
        double perVisit = Math.min(typical, maximum);
        int visits = perVisit <= 0 || demand <= 0 ? 0 : (int) Math.ceil(demand / perVisit);
        String basis = week == null ? "样本不足" : peers.isEmpty() ? "本站历史" : "相似点位";
        var samples = peers.isEmpty() ? own.history : peers.stream().flatMap(p -> p.site.history.stream()).toList();
        String rhythm = text(project(own).get("rhythm"));
        String recommendation = visits > 0 ? visits + " 车次 / 周" : rhythm.isEmpty() ? "待核对" : rhythm;
        String reference = basis + (peers.isEmpty() ? "" : " · " + String.join("、",
                peers.stream().map(p -> text(p.site.site.get("name"))).toList())) + " · 样本 " + samples.size() + " 批";
        return map("siteId", own.id(), "site", s.get("name"), "company", s.get("company"), "code", s.get("code"),
                "zone", s.get("zone"), "history", own.history, "days", own.days.size(), "level", s.get("level"),
                "peers", peers.stream().map(p -> map("siteId", p.site.id(), "name", p.site.site.get("name"),
                        "score", round(p.score), "week", round(p.site.rate))).toList(),
                "basis", basis, "week", week == null ? null : round(week), "baseline", own.history.size() < 2 ? null : round(own.baseline),
                "qty", round(qty), "pending", pending.stream().map(b -> map("id", b.get("id"), "status", b.get("status"))).toList(),
                "capacityT", maximum, "typicalT", round(typical), "frequency", visits == 0 ? null : visits, "urgent", urgent,
                "support", own.rate == null ? "低" : own.days.size() >= 6 ? "较多" : "有限",
                "samples", samples, "reference", reference, "recommendation", recommendation);
    }

    private Map<String,Object> backtest() {
        var training = new LabForecast(state, end.minusDays(7));
        var cases = new ArrayList<Map<String,Object>>();
        double error = 0, baselineError = 0;
        for (var past : training.series) {
            var estimate = predict(past, training.neighbors(past));
            if (estimate == null || past.history.size() < 2) continue;
            var now = series.stream().filter(s -> s.id().equals(past.id())).findFirst().orElseThrow();
            var test = now.days.tailMap(end.minusDays(6));
            if (test.isEmpty()) continue;
            double actual = test.values().stream().mapToDouble(Double::doubleValue).sum();
            error += Math.abs(estimate - actual);
            baselineError += Math.abs(past.baseline - actual);
            cases.add(map("siteId", past.id(), "forecastT", round(estimate), "actualT", round(actual),
                    "baselineT", round(past.baseline)));
        }
        int n = cases.size();
        return map("cutoff", training.end.toString(), "count", n, "cases", cases,
                "maeT", n == 0 ? null : round(error/n), "baselineMaeT", n == 0 ? null : round(baselineError/n));
    }

    public static Map<String,Object> run(Registry state) {
        var model = new LabForecast(state, LocalDate.parse(TODAY));
        return map("version", state.version(), "model", MODEL, "asOf", TODAY, "horizonDays", 7,
                "rows", model.series.stream().map(model::row).toList(), "backtest", model.backtest());
    }

    static String period() {
        return LocalDate.parse(TODAY).plusDays(1).toString();
    }

    static void snapshot(Registry state, Map<String,Object> site, Map<String,Object> record) {
        var model = new LabForecast(state, LocalDate.parse(TODAY));
        var own = model.series.stream().filter(s -> s.id().equals(site.get("id"))).findFirst()
                .orElseThrow(() -> new RuleViolation(400, "请选择正常的产废点"));
        var result = model.row(own);
        var samples = history(result, "samples");
        String sampleIds = samples.isEmpty() ? "无签收样本" : String.join("、", samples.stream()
                .map(b -> b.get("id") + " " + measure(b.get("received")) + "吨").toList());
        record.putAll(map("model", MODEL, "version", state.version(), "result", result,
                "pending", result.get("qty"), "recommendation", result.get("recommendation"),
                "basis", result.get("reference"), "sampleIds", sampleIds, "period", period(),
                "project", model.project(own).getOrDefault("id", "未建档")));
        if (result.get("week") != null) record.put("week", result.get("week"));
    }
}
