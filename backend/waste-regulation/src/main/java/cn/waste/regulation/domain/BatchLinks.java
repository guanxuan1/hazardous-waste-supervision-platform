package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Build the forward and reverse references from the same permission-filtered snapshot. */
final class BatchLinks {
    private final Map<String,Map<String,Object>> forms = new HashMap<>();
    private final Map<String,String> companies = new HashMap<>();
    private final Map<String,List<String>> alerts = new HashMap<>();

    BatchLinks(Registry visible) {
        var data = visible.data();
        for (var r : data.getOrDefault("dossiers", List.of())) forms.put(text(r.get("id")), r);
        for (var r : data.getOrDefault("companies", List.of())) companies.put(text(r.get("name")), text(r.get("id")));
        for (var r : data.getOrDefault("alerts", List.of())) {
            for (String key : List.of("batch", "source")) {
                String id = text(r.get(key));
                if (!id.isEmpty()) alerts.computeIfAbsent(id, k -> new ArrayList<>()).add(text(r.get("id")));
            }
        }
    }

    private static void add(Map<String,List<String>> links, String label, Object... values) {
        var refs = links.computeIfAbsent(label, k -> new ArrayList<>());
        for (Object value : values) {
            String ref = text(value);
            if (!ref.isEmpty() && !refs.contains(ref)) refs.add(ref);
        }
    }

    Map<String,List<String>> of(Map<String,Object> row) {
        var links = new LinkedHashMap<String,List<String>>();
        String id = text(row.get("id"));
        boolean water = BatchIndex.water(row);
        add(links, "企业", companies.get(row.get("company")), row.get("company"));
        if (row.get("previousBatchNos") instanceof List<?> old && !old.isEmpty())
            add(links, "曾用批次号", old.toArray());
        if (water) {
            var plan = forms.getOrDefault(row.get("parent"), Map.of());
            var agreement = forms.getOrDefault(plan.get("parent"), Map.of());
            add(links, "申报计划", plan.get("id"));
            add(links, "合同", agreement.get("id"), agreement.get("reference"));
        } else {
            add(links, "申报单", id);
            if (forms.containsKey(row.get("weeklyPlanId"))) add(links, "周计划", row.get("weeklyPlanId"));
        }
        // These steps are embedded on the source record. Use local locators only once the step exists.
        add(links, "预约单", text(row.get("slot")).isEmpty() ? "" : "YY-" + id);
        add(links, "派车单", water ? (text(row.get("plate")).isEmpty() ? "" : "PCD-" + id) : TraceInput.task(row),
                row.get("tripId"));
        add(links, "计量记录", row.get(water ? "collected" : "handover") == null ? "" : "JL-" + id + "-01",
                row.get("received") == null ? "" : "JL-" + id + "-02");
        for (var o : TraceInput.observations(row)) {
            add(links, TraceInput.METERS.contains(o.get("kind")) ? "计量记录" : "源记录", o.get("recordId"));
        }
        add(links, "影像附件");
        if (row.containsKey("files")) for (var file : history(row, "files")) add(links, "影像附件", file.get("id"));
        add(links, "联单", water ? row.get("manifestNo") : row.get("manifest"), water ? id : null);
        if (!water) add(links, "入库台账", row.get("received") == null ? "" : "RK-" + id);
        add(links, "外部入库单", row.get("inboundNo"));
        add(links, "处置凭证", row.get("receipt"));
        add(links, "结算单", row.get("settlementNo"));
        add(links, "异常工单", alerts.getOrDefault(id, List.of()).toArray());
        return links;
    }

    static boolean matches(Map<String,Object> row, String ref) {
        if (ref.equals(row.get("id")) || ref.equals(row.get("batchNo")) || ref.equals(row.get("batchHash"))) return true;
        if (ref.length() == 64 && row.get("previousBatchNos") instanceof List<?> aliases
                && aliases.stream().anyMatch(n -> ref.equals(BatchIndex.digest(text(n))))) return true;
        if (row.get("invalidReceipts") instanceof List<?> old && old.contains(ref)) return true;
        if (row.containsKey("files") && history(row, "files").stream().anyMatch(f -> ref.equals(f.get("sha256")))) return true;
        return row.get("batchLinks") instanceof Map<?,?> links && links.values().stream()
                .anyMatch(values -> values instanceof List<?> refs && refs.contains(ref));
    }
}
