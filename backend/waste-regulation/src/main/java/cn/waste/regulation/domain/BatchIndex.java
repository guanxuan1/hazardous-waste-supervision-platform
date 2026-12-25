package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Stream;

import static cn.waste.regulation.domain.Values.*;

/** One active index per declaration or water transfer. Keep the source id for all existing foreign keys. */
public final class BatchIndex {
    private BatchIndex() {}

    static Stream<Map<String,Object>> records(Registry state) {
        return Stream.concat(state.data().getOrDefault("batches", List.of()).stream(),
                state.data().getOrDefault("dossiers", List.of()).stream().filter(BatchIndex::water));
    }

    static boolean water(Map<String,Object> row) {
        return "pickup".equals(row.get("kind"));
    }

    public static List<Map<String,Object>> backfill(Registry state) {
        var changed = new LinkedHashMap<Object,Map<String,Object>>();
        // Issue legacy numbers first so printed QR codes for the original sample still work.
        records(state).filter(r -> text(r.get("batchNo")).isEmpty()).forEach(row -> {
            issue(state, row);
            changed.put(row.get("id"), row);
        });
        for (var company : state.data().get("companies")) {
            if ("dongguan".equals(company.get("scenario")) && !company.containsKey("regionCode")) {
                company.put("regionCode", "441900");
                changed.put(company.get("id"), company);
            }
        }
        records(state).forEach(row -> {
            if (complete(state, row)) changed.put(row.get("id"), row);
        });
        return List.copyOf(changed.values());
    }

    static void completePending(Change c, Map<String,Object> archive) {
        boolean region = "companies".equals(c.key);
        records(c.snapshot()).filter(row -> region ? archive.get("name").equals(row.get("company")) : water(row))
                .forEach(row -> {
                    String old = text(row.get("batchNo"));
                    if (!complete(c.snapshot(), row)) return;
                    c.touch(water(row) ? "dossiers" : "batches", row);
                    c.event(row, "补齐批次编码", archive.get("id") + " · " + old + " → " + row.get("batchNo"));
                });
    }

    // Replace only unresolved segments. Category codes themselves may contain hyphens.
    private static boolean complete(Registry state, Map<String,Object> row) {
        String pending = text(row.get("batchPending"));
        if (pending.isEmpty()) return false;
        var remaining = new ArrayList<>(Arrays.asList(pending.split("、")));
        String old = text(row.get("batchNo")), next = old;
        if (remaining.contains("区域") && old.matches("TMP[A-F0-9]{6}-.+")) {
            String region = state.data().get("companies").stream()
                    .filter(r -> Objects.equals(row.get("company"), r.get("name")))
                    .map(r -> text(r.get("regionCode"))).findFirst().orElse("");
            if (validCode(region)) {
                next = region + old.substring(old.indexOf('-'));
                remaining.remove("区域");
            }
        }
        if (water(row) && remaining.contains("品类") && next.matches(".+-TMP[A-F0-9]{6}")) {
            String code = waterCode(state, row);
            if (validCode(code)) {
                next = next.substring(0, next.lastIndexOf('-') + 1) + code;
                remaining.remove("品类");
            }
        }
        if (old.equals(next)) return false;
        row.put("batchNo", next);
        row.put("batchHash", digest(next));
        remember(row, old, true);
        if (remaining.isEmpty()) row.remove("batchPending");
        else row.put("batchPending", String.join("、", remaining));
        return true;
    }

    // Only draft edits and rejected declarations can correct the coding inputs.
    static void reviseDraft(Change c, Map<String,Object> row, Object previousCompany, Object previousCode) {
        boolean sameOwner = Objects.equals(previousCompany, row.get("company"));
        if (sameOwner && Objects.equals(previousCode, row.get(water(row) ? "waterType" : "code"))) return;
        String previous = text(row.remove("batchNo"));
        row.remove("batchPending");
        issue(c.snapshot(), row);
        remember(row, previous, sameOwner);
        c.event(row, "更正批次编码", "新批次号 " + row.get("batchNo"));
    }

    private static void remember(Map<String,Object> row, String previous, boolean sameOwner) {
        var aliases = new LinkedHashSet<String>();
        if (sameOwner) {
            if (row.get("previousBatchNos") instanceof List<?> old) old.forEach(n -> aliases.add(text(n)));
            aliases.add(previous);
            aliases.remove(row.get("batchNo"));
        }
        row.put("previousBatchNos", new ArrayList<>(aliases));
    }

    static void issue(Registry state, Map<String,Object> row) {
        if (!text(row.get("batchNo")).isEmpty()) return;
        var company = state.data().get("companies").stream()
                .filter(r -> Objects.equals(row.get("company"), r.get("name"))).findFirst().orElse(Map.of());
        var pending = new ArrayList<String>();
        String region = segment(company.get("regionCode"), row.get("zone"), "区域", pending);
        String enterprise = segment(text(company.get("id")).replace("-", ""), row.get("company"), "企业", pending);
        String date = segment(text(row.get("date")).replace("-", ""), row.get("id"), "日期", pending);
        // PC and YW have separate transactional sequences, so include the source prefix.
        String serial = text(row.get("id")).replace("-", "");
        String code = water(row) ? waterCode(state, row) : text(row.get("code"));
        String category = segment(code, row.get(water(row) ? "waterType" : "waste"), "品类", pending);
        String number = String.join("-", region, enterprise, date, serial, category);
        row.put("batchNo", number);
        row.put("batchHash", digest(number));
        if (!pending.isEmpty()) row.put("batchPending", String.join("、", pending));
    }

    private static String waterCode(Registry state, Map<String,Object> row) {
        var codes = state.data().get("wastes").stream()
                .filter(w -> "启用".equals(w.get("status")) && "零散工业废水".equals(w.get("objectClass")))
                .filter(w -> Objects.equals(row.get("waterType"), w.get("name"))
                        || Objects.equals(row.get("waterType"), w.get("category")))
                .map(w -> text(w.get("code"))).distinct().toList();
        return codes.size() == 1 ? codes.getFirst() : "";
    }

    private static boolean validCode(String code) {
        return code.matches("[A-Za-z0-9][A-Za-z0-9_-]{0,39}") && !code.matches("TMP[A-F0-9]{6}");
    }

    private static String segment(Object value, Object fallback, String label, List<String> pending) {
        String code = text(value);
        if (validCode(code)) return code;
        pending.add(label);
        return "TMP" + digest(text(fallback)).substring(0, 6).toUpperCase(Locale.ROOT);
    }

    static String digest(String value) {
        return Evidence.sha256(value.getBytes(StandardCharsets.UTF_8));
    }

    static void link(Change c, Map<String,Object> row) {
        c.allow("处置员");
        require(row != null && ("batches".equals(c.key) || ("dossiers".equals(c.key) && water(row))), "请选择批次");
        require(row.get("received") != null, "请先完成签收或接收", 409);
        mandatory(c.note, "登记依据");
        var changes = new ArrayList<String>();
        require(!c.fields.containsKey("receipt"), "请通过处置流程登记回执", 409);
        if (water(row) && !text(c.fields.get("settlementNo")).isEmpty())
            require("已确认".equals(row.get("billing")), "请先完成收水联单对账", 409);
        register(c, row, "inboundNo", "入库单", changes);
        register(c, row, "settlementNo", "结算单", changes);
        require(text(row.get("settlementNo")).isEmpty() || !text(row.get("receipt")).isEmpty(),
                "请先关联处置凭证再登记结算单", 409);
        require(!changes.isEmpty(), "请填写新增的关联编号");
        c.event(row, "登记关联单据", String.join(" · ", changes) + " · " + c.note);
    }

    static void checkReceipt(Change c, String receipt) {
        require(records(c.snapshot()).noneMatch(r -> receipt.equals(r.get("receipt"))),
                "处置凭证已关联，请核对编号", 409);
        require(c.rows("batches").stream().noneMatch(r -> r.get("invalidReceipts") instanceof List<?> old
                && old.contains(receipt)), "原处置回执已失效，请填写换发的回执号");
    }

    private static void register(Change c, Map<String,Object> row, String key, String name, List<String> changes) {
        String value = text(c.fields.get(key));
        if (value.isEmpty() || value.equals(row.get(key))) return;
        require(value.length() <= 100, name + "编号过长");
        require(text(row.get(key)).isEmpty(), name + "已登记，不可覆盖", 409);
        row.put(key, value);
        changes.add(name + " " + value);
    }
}
