package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** One open trip per truck. Old records have no trip id and use the active plate. */
final class DispatchTrip {
    private DispatchTrip() {}

    static boolean active(Map<String,Object> b) {
        return "已派车".equals(b.get("status")) || "在途".equals(b.get("status"));
    }

    static boolean started(Map<String,Object> b) {
        return "在途".equals(b.get("status")) || "到达".equals(b.get("driverNode"));
    }

    static List<?> order(Map<String,Object> b) {
        if (b.get("plannedRoute") instanceof Map<?,?> plan && plan.get("trip") instanceof Map<?,?> trip
                && trip.get("order") instanceof List<?> order) return order;
        return List.of();
    }

    static List<Map<String,Object>> open(List<Map<String,Object>> batches, String plate) {
        var members = batches.stream().filter(b -> active(b) && plate.equals(b.get("plate"))).toList();
        if (members.size() < 2) return members;
        var order = order(members.getFirst());
        return members.stream().sorted(Comparator.comparingInt((Map<String,Object> b) -> {
            int index = order.indexOf(b.get("id"));
            return index < 0 ? Integer.MAX_VALUE : index;
        }).thenComparing(b -> text(b.get("id")))).toList();
    }

    // Pre-feedback in-transit records must remain receivable, without fabricating events.
    private static boolean departed(Map<String,Object> b) {
        return "在途".equals(b.get("status")) && ("离开".equals(b.get("driverNode"))
                || (text(b.get("tripId")).isEmpty() && text(b.get("driverNode")).isEmpty()));
    }

    static String waitReason(Map<String,Object> row, List<Map<String,Object>> members) {
        if ("已派车".equals(row.get("status"))) {
            if (!"接单".equals(row.get("driverNode"))) return "";
            for (var other : members) {
                if (other.get("id").equals(row.get("id"))) break;
                if (!departed(other)) return "待前站离开";
            }
            return "";
        }
        if (!departed(row)) return "待司机离开";
        return members.stream().allMatch(DispatchTrip::departed) ? "" : "待同车取运完成";
    }

    static void requireReady(Change c, Map<String,Object> row) {
        String reason = waitReason(row, open(c.rows("batches"), text(row.get("plate"))));
        require(reason.isEmpty(), reason, 409);
    }

    static void describe(Map<String,Object> row, List<Map<String,Object>> batches) {
        if (!active(row)) return;
        var members = open(batches, text(row.get("plate")));
        row.put("tripWait", waitReason(row, members));
        row.put("tripStarted", members.stream().anyMatch(DispatchTrip::started));
        var order = order(row);
        int position = order.indexOf(row.get("id"));
        if (position >= 0) {
            row.put("stopNumber", position + 1);
            row.put("stopCount", order.size());
            if (row.get("plannedRoute") instanceof Map<?,?> plan && plan.get("trip") instanceof Map<?,?> trip
                    && trip.get("eta") instanceof List<?> eta && position < eta.size()) {
                row.put("eta", eta.get(position));
            }
        }
    }

    static void checkReceipt(Change c, Map<String,Object> row, BigDecimal capacity) {
        String trip = text(row.get("tripId"));
        if (trip.isEmpty()) return;
        BigDecimal sum = c.rows("batches").stream().filter(b -> trip.equals(b.get("tripId")))
                .map(b -> b.get("received")).filter(Objects::nonNull).map(Values::decimal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (sum.compareTo(capacity) > 0) {
            AlertWorkflow.alert(c, row, "车次签收超核载", trip + " 累计签收 " + measure(sum)
                    + " 吨，超过核载 " + measure(capacity) + " 吨", "高风险", c.id, trip, "", true);
        }
    }
}
