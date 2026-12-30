package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Standalone service records. Water transfers never enter hazardous-waste batch totals. */
final class Dossiers {
    static final String KEY = "dossiers";
    static final String ENTERPRISE = "企业经办人", CENTER = "处置员", REVIEW = "审批员";
    private static final Map<String,String> TITLES = Map.ofEntries(
        Map.entry("supplement","其他情况报备"),Map.entry("closure","企业注销"),
        Map.entry("filing","企业报备"),Map.entry("change","信息变更"),Map.entry("agreement","废水合同"),
        Map.entry("annual","年度转移计划"),Map.entry("pickup","收水联单"),Map.entry("monthly","储水与能耗"),
        Map.entry("outlet","处理排放"),Map.entry("quality","污染物检测"),
        Map.entry("project","实验室改造"),Map.entry("weekly","收运周计划"));

    static void apply(Change c, Map<String,Object> row) {
        if ("publishWaterTemplate".equals(c.action)) {
            WaterPapers.publish(c);
            return;
        }
        String kind = text((row == null ? c.fields : row).get("kind"));
        require(TITLES.containsKey(kind), "未知业务单据");
        if (WaterRecords.application(kind)) {
            WaterRecords.apply(c, row, kind, TITLES.get(kind));
            return;
        }
        String author = switch (kind) {
            case "outlet" -> CENTER;
            case "weekly" -> "调度员";
            default -> ENTERPRISE;
        };
        if ("save".equals(c.action)) {
            if ("outlet".equals(kind)) c.allow(ENTERPRISE,CENTER);
            else c.allow(author);
            require(row == null,"当前记录不能修改，请核对办理状态");
            var data = map("kind",kind, "name",TITLES.get(kind), "note",c.note, "status","草稿");
            if (kind.equals("project") || kind.equals("weekly")) FieldWork.plan(c, data, kind);
            else WaterRecords.monthly(c, data, kind);
            data.put("events", new ArrayList<>());
            data.put("files", new ArrayList<>());
            row = c.add(KEY, data);
            if ("outlet".equals(kind)) RegulationPolicy.outlet(c,row);
            c.event(row, "保存" + TITLES.get(kind), row.get("status") + " " + c.note);
            return;
        }
        require(row != null, "请选择办理记录");
        if ("upload".equals(c.action)) {
            if ("pickup".equals(kind)) c.allow(author,CENTER,"驾驶员");
            else c.allow(author, CENTER);
            c.event(row, "上传佐证", c.upload(row));
            return;
        }
        throw new RuleViolation(400,"该记录仅供查询");
    }

    static String input(Change c, String field, String label) {
        return mandatory(c.fields.get(field), label);
    }

    static void copy(Change c, Map<String,Object> row, String... fields) {
        for (int i=0; i<fields.length; i+=2) row.put(fields[i],input(c,fields[i],fields[i+1]));
    }

    static void unique(Change c, Map<String,Object> row, String... keys) {
        require(c.rows(KEY).stream().noneMatch(other -> other!=row && !c.id.equals(other.get("id"))
                && row.get("kind").equals(other.get("kind"))
                && !("annual".equals(row.get("kind")) && "草稿".equals(other.get("status")))
                && Arrays.stream(keys).allMatch(k -> Objects.equals(row.get(k),other.get(k)))),
                "该对象在此期间已有记录，请核对原单据", 409);
    }
}
