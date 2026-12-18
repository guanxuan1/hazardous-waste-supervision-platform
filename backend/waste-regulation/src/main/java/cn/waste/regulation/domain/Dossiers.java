package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Standalone service records. Water transfers never enter hazardous-waste batch totals. */
final class Dossiers {
    static final String KEY = "dossiers";
    static final String ENTERPRISE = "企业经办人", CENTER = "处置员", REVIEW = "审批员";
    private static final Map<String,String> TITLES = Map.of(
        "filing","企业报备", "agreement","废水合同", "annual","年度转移计划", "pickup","收水联单",
        "monthly","储水与能耗", "outlet","处理排放", "quality","污染物检测",
        "project","实验室改造", "weekly","收运周计划");

    static void apply(Change c, Map<String,Object> row) {
        String kind = text((row == null ? c.fields : row).get("kind"));
        require(TITLES.containsKey(kind), "未知业务单据");
        String author = switch (kind) {
            case "outlet" -> CENTER;
            case "weekly" -> "调度员";
            default -> ENTERPRISE;
        };
        boolean immediate = Set.of("project","weekly","monthly","outlet","quality").contains(kind);
        if ("save".equals(c.action)) {
            c.allow(author);
            require(row == null || (!immediate && Set.of("草稿","退回修改").contains(row.get("status"))),
                    "当前记录不能修改，请核对办理状态");
            var data = map("kind",kind, "name",TITLES.get(kind), "note",c.note, "status","草稿");
            if (kind.equals("project") || kind.equals("weekly")) FieldWork.plan(c, data, kind);
            else WaterRecords.fill(c, data, kind);
            if (row == null) {
                data.put("events", new ArrayList<>());
                data.put("files", new ArrayList<>());
                row = c.add(KEY, data);
            } else {
                require(Objects.equals(row.get("company"),data.get("company")), "不可更换申请主体");
                row.putAll(data);
            }
            c.event(row, "保存" + TITLES.get(kind), row.get("status") + " " + c.note);
            return;
        }
        require(row != null, "请选择办理记录");
        if ("upload".equals(c.action)) {
            c.allow(author, CENTER);
            c.event(row, "上传佐证", c.upload(row));
            return;
        }
        WaterRecords.advance(c, row, kind);
    }

    static String input(Change c, String field, String label) {
        return mandatory(c.fields.get(field), label);
    }

    static void copy(Change c, Map<String,Object> row, String... fields) {
        for (int i=0; i<fields.length; i+=2) row.put(fields[i],input(c,fields[i],fields[i+1]));
    }

    static void unique(Change c, Map<String,Object> row, String... keys) {
        require(c.rows(KEY).stream().noneMatch(other -> !c.id.equals(other.get("id"))
                && row.get("kind").equals(other.get("kind"))
                && Arrays.stream(keys).allMatch(k -> Objects.equals(row.get(k),other.get(k)))),
                "该对象在此期间已有记录，请核对原单据", 409);
    }
}
