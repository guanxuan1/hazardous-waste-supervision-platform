package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;
import java.util.stream.Collectors;

import static cn.waste.regulation.domain.Values.*;

/** Monthly industrial wastewater reports and pickup tickets only. No hazardous-waste samples or unit conversions. */
public final class WaterOutlook {
    private WaterOutlook() {}
    private static final int HISTORY = 3;
    private static final int HORIZON = 7;

    public static Map<String,Object> run(Registry visible) {
        var today = LocalDate.parse(TODAY);
        var dossiers = visible.data().getOrDefault("dossiers", List.of()).stream()
                .filter(r -> Set.of("monthly", "pickup", "filing", "annual").contains(text(r.get("kind"))))
                .filter(r -> text(r.get("date")).compareTo(TODAY) <= 0)
                .collect(Collectors.groupingBy(r -> text(r.get("company")), TreeMap::new, Collectors.toList()));
        // Only show units in the caller's scope. A driver's subset of pickup tickets is not a site balance.
        var rows = visible.data().getOrDefault("companies", List.of()).stream()
                .filter(c -> "产废企业".equals(c.get("type")) && dossiers.containsKey(c.get("name")))
                .map(c -> project(c, dossiers.get(c.get("name")), today)).toList();
        return map("version", visible.version(), "model", "water-balance-1.0", "asOf", TODAY,
                "start", today.plusDays(1).toString(), "end", today.plusDays(HORIZON).toString(), "rows", rows);
    }

    private static Map<String,Object> project(Map<String,Object> company, List<Map<String,Object>> docs, LocalDate today) {
        var tickets = docs.stream().filter(t -> "pickup".equals(t.get("kind"))).toList();
        var confirmed = tickets.stream().filter(t -> "待转移".equals(t.get("status")) && t.get("collected") == null)
                .filter(t -> text(t.get("day")).compareTo(TODAY) > 0
                        && text(t.get("day")).compareTo(today.plusDays(HORIZON).toString()) <= 0).toList();
        BigDecimal booked = sum(confirmed, "amount");
        var periods = new ArrayList<Map<String,Object>>();
        var previous = YearMonth.from(today).minusMonths(1);
        BigDecimal generation = BigDecimal.ZERO, transferred = BigDecimal.ZERO, newerOpening = null;
        int days = 0;
        String reason = "";
        for (int i = 0; i < HISTORY; i++) {
            var month = previous.minusMonths(i);
            String period = month.toString();
            var reports = docs.stream().filter(r -> "monthly".equals(r.get("kind"))
                    && period.equals(r.get("period")) && "已登记".equals(r.get("status"))).toList();
            if (reports.size() != 1) {
                reason = period + (reports.isEmpty() ? " 缺少企业月报" : " 月报不唯一");
                break;
            }
            var r = reports.getFirst();
            var trips = tickets.stream().filter(t -> text(t.get("collectDay")).startsWith(period + "-")).toList();
            if (r.get("opening") == null || r.get("closing") == null || r.get("generated") == null
                    || trips.stream().anyMatch(t -> t.get("collected") == null)) {
                reason = period + " 月报或实收记录不全";
                break;
            }
            BigDecimal collected = sum(trips, "collected"), opening = decimal(r.get("opening")),
                    closing = decimal(r.get("closing")), generated = decimal(r.get("generated"));
            BigDecimal gap = opening.add(generated).subtract(collected).subtract(closing);
            boolean continuous = newerOpening == null || closing.compareTo(newerOpening) == 0;
            boolean valid = gap.signum() == 0 && continuous;
            periods.add(map("period", period, "report", r.get("id"), "generatedT", generated,
                    "openingT", opening, "closingT", closing, "collectedT", collected, "gapT", gap, "used", valid,
                    "tickets", trips.stream().map(t -> t.get("id")).toList()));
            if (!valid) {
                reason = period + (continuous ? " 企业库存差额待核对" : " 跨月库存衔接待核对");
                break;
            }
            generation = generation.add(generated);
            transferred = transferred.add(collected);
            days += month.lengthOfMonth();
            newerOpening = opening;
        }
        return map("companyId", company.get("id"), "company", company.get("name"), "zone", company.get("zone"),
                "days", days, "generatedWeekT", weekly(generation, days), "pickupWeekT", weekly(transferred, days),
                "bookedT", booked, "bookings", confirmed.stream().map(t -> t.get("id")).toList(),
                "periods", periods, "stopReason", reason,
                "support", days == 0 ? "待核对" : days < 56 ? "单月参考" : "多月参考");
    }

    private static BigDecimal weekly(BigDecimal amount, int days) {
        return days == 0 ? null : amount.multiply(BigDecimal.valueOf(HORIZON))
                .divide(BigDecimal.valueOf(days), 3, RoundingMode.HALF_UP);
    }

    private static BigDecimal sum(List<Map<String,Object>> rows, String key) {
        return rows.stream().map(r -> decimal(r.get(key))).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
