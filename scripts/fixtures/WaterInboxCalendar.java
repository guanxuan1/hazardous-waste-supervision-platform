package cn.waste.regulation.domain;

import static cn.waste.regulation.domain.Values.map;

/** Standalone calendar fixture for scripts/verify-water.mjs. The platform clock and database are left untouched. */
public final class WaterInboxCalendar {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }

    public static void main(String[] args) {
        String start="2026-12-17";
        check(WaterInbox.due(start,3).equals("2026-12-22"),"three working days");
        check(WaterInbox.due(start,5).equals("2026-12-24"),"five working days");
        System.setProperty("waste.water.holidays","2026-12-18,2026-12-21");
        check(WaterInbox.due(start,3).equals("2026-12-24"),"weekday closures");
        System.setProperty("waste.water.workdays","2026-12-19");
        check(WaterInbox.due(start,3).equals("2026-12-23"),"Saturday makeup day");
        check(WaterInbox.due(start,5).equals("2026-12-25"),"adjusted five working days");
        var row=map("kind","filing","status","审核中","dueDay",start);
        check(Boolean.FALSE.equals(WaterInbox.describe(row,null).get("overdue")),"due today is not late");
        row.put("dueDay","2026-12-16");
        check(Boolean.TRUE.equals(WaterInbox.describe(row,null).get("overdue")),"late review");
        var decision=map();
        WaterInbox.timing(row,decision,"approve");
        check(Boolean.TRUE.equals(decision.get("overdue")),"retain late approval history");
        row.put("status","退回修改");
        check(Boolean.FALSE.equals(WaterInbox.describe(row,null).get("overdue")),"returned review");
        row.putAll(map("kind","pickup","status","处理中心确认","transferDueDay","2026-12-16"));
        var delayed=WaterInbox.describe(row,null);
        check(Boolean.TRUE.equals(delayed.get("overdue")) && Boolean.TRUE.equals(delayed.get("transferOverdue")),"late pickup");
        row.put("repliedAt",start);
        delayed=WaterInbox.describe(row,null);
        check(Boolean.FALSE.equals(delayed.get("overdue")) && Boolean.TRUE.equals(delayed.get("transferOverdue")),"late transfer after reply");
        row.put("status","已接收");
        check(Boolean.FALSE.equals(WaterInbox.describe(row,null).get("transferOverdue")),"received");
        var receipt=map();
        WaterInbox.timing(row,receipt,"receive");
        check(Boolean.TRUE.equals(receipt.get("transferOverdue")),"retain late delivery history");
        System.out.println("Calendar passed: start Dec 17, due Dec 22/24, adjusted Dec 23/25, overdue, reply and receipt boundaries");
    }
}
