package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.RuleViolation;
import cn.waste.regulation.domain.model.Registry;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Older demo databases use the original plates as foreign keys. Keep those keys on disk. */
final class DemoPlateAliases {
    // Pin both the original demo ID and plate so custom vehicles are never re-labelled.
    private static final Map<String,String> LEGACY = Map.ofEntries(
            Map.entry("CL-2612-001", "京A·6218T"), Map.entry("CL-2612-002", "京A·8732K"),
            Map.entry("CL-2612-003", "京B·6190G"), Map.entry("CL-2612-004", "京A·7863D"),
            Map.entry("CL-2612-005", "京B·3118H"), Map.entry("CL-2612-006", "京A·9832J"),
            Map.entry("CL-2612-007", "京B·8375M"), Map.entry("CL-2612-008", "京A·1927P"),
            Map.entry("CL-2612-009", "京B·2870R"), Map.entry("CL-2612-010", "京A·7931N"),
            Map.entry("CL-2612-011", "京B·9831T"), Map.entry("CL-2612-012", "京A·9913E"));
    private static final Pattern PLATE = Pattern.compile("京[AB]·[A-Z0-9]{5}(?![A-Z0-9])");
    private final Map<String,String> display = new HashMap<>();
    private final Map<String,String> stored = new HashMap<>();

    DemoPlateAliases(Registry state) {
        var fleet = state.data().get("vehicles");
        var occupied = new HashSet<>();
        for (var car : fleet) occupied.add(car.get("plate"));
        for (var car : fleet) {
            String old = LEGACY.get(car.get("id"));
            if (old == null || !old.equals(car.get("plate"))) continue;
            String plate = "粤" + old.substring(1);
            if (occupied.contains(plate)) continue;
            display.put(old, plate);
            stored.put(plate, old);
        }
    }

    private static void translate(Map<String,Object> row, Map<String,String> aliases) {
        Object plate = row.get("plate");
        String replacement = aliases.get(plate);
        if (replacement == null) return;
        if (plate.equals(row.get("name"))) row.put("name", replacement);
        row.put("plate", replacement);
    }

    void exposeKeys(Registry state) {
        if (display.isEmpty()) return;
        for (String kind : List.of("vehicles", "batches")) {
            for (var row : state.data().get(kind)) translate(row, display);
        }
    }

    void restoreKeys(Change change) {
        if (display.isEmpty()) return;
        for (var edit : change.mutations()) {
            if (edit.row() == null) continue;
            if (edit.kind().equals("vehicles") && display.containsKey(edit.row().get("plate"))) {
                throw new RuleViolation(409, "该车牌已用于旧版演示车辆，请使用其他车牌");
            }
            if (edit.kind().equals("vehicles") || edit.kind().equals("batches")) translate(edit.row(), stored);
        }
    }

    // Translate historic text only in the outgoing snapshot, never before a save.
    private String label(String text) {
        return PLATE.matcher(text).replaceAll(m -> display.getOrDefault(m.group(), m.group()));
    }

    static Registry snapshot(Registry state) {
        var aliases = new DemoPlateAliases(state);
        if (aliases.display.isEmpty()) return state;
        aliases.exposeKeys(state);
        for (var alert : state.data().get("alerts")) {
            alert.computeIfPresent("reason", (k, reason) -> aliases.label(reason.toString()));
        }
        for (var log : state.data().get("logs")) {
            log.computeIfPresent("note", (k, note) -> aliases.label(note.toString()));
        }
        for (String kind : List.of("batches", "alerts")) {
            for (var row : state.data().get(kind)) {
                if (!(row.get("events") instanceof List<?> events)) continue;
                for (var item : events) {
                    if (item instanceof Map<?,?> event && event.get("note") instanceof String note) {
                        @SuppressWarnings("unchecked")
                        var fields = (Map<String,Object>) event;
                        fields.put("note", aliases.label(note));
                    }
                }
            }
        }
        return state;
    }
}
