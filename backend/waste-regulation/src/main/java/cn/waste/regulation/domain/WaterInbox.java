package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import java.time.*;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

/** A task is derived from the same authorised record as its detail. No second mutable inbox. */
public final class WaterInbox {
    private WaterInbox() {}

    // Pilot calendar. An explicit makeup day takes precedence over the normal weekday schedule.
    static String due(String start, int days) {
        var holidays=splitCodes(System.getProperty("waste.water.holidays",""));
        var workdays=splitCodes(System.getProperty("waste.water.workdays",""));
        var d=LocalDate.parse(start);
        while (days>0) {
            d=d.plusDays(1);
            if (workdays.contains(d.toString()) || (d.getDayOfWeek().getValue()<=5 && !holidays.contains(d.toString()))) days--;
        }
        return d.toString();
    }

    static void submitted(Change c, Map<String,Object> row, String waiting) {
        String kind=text(row.get("kind"));
        int rev=decimal(row.getOrDefault("submission",0)).intValue()+1;
        row.keySet().removeAll(Set.of("returnItems","returnReason","withdrawnAt","workDay","workSlot","repliedAt","replyDay",
                "reminderCount","remindedAt","dueDay","transferDueDay"));
        row.putAll(map("submittedAt",c.now,"submittedDay",TODAY,"submission",rev,
                "submissionReceipt",row.get("id")+"-"+rev));
        if ("审核中".equals(waiting)) {
            if ("filing".equals(kind) || "annual".equals(kind)) row.put("dueDay",due(TODAY,5));
        } else if ("pickup".equals(kind)) {
            row.put("dueDay",due(TODAY,3));
            row.put("transferDueDay",due(TODAY,5));
        }
        var version=new LinkedHashMap<>(row);
        version.keySet().removeAll(Set.of("events","submissions","files","detached","priorPolicies","determinedBy","permitCheck"));
        version.put("status",waiting);
        version.put("files",history(row,"files").stream().map(file -> map("id",file.get("id"),
                "name",file.get("name"),"purpose",file.get("purpose"),"sha256",file.get("sha256"))).toList());
        history(row,"submissions").add(version);
    }

    public static Map<String,Object> describe(Map<String,Object> source, Actor actor) {
        if (!WaterRecords.application(text(source.get("kind")))) return source;
        var r=new LinkedHashMap<>(source);
        String kind=text(r.get("kind")), status=text(r.get("status"));
        boolean pickup="pickup".equals(kind);
        String role="", task="";
        switch (status) {
            case "草稿" -> {
                if (pickup && r.containsKey("requestedAt") && !Clearance.permitted(r)) {
                    role=REVIEW;
                    task=RegulationPolicy.determined(r)?"核验资质":"核查定性";
                } else if (pickup && r.containsKey("requestedAt")) {
                    role=ENTERPRISE;
                    task="提交拉水申请";
                }
            }
            case "待定性暂存/核查" -> { role=REVIEW; task="核查定性"; }
            case "退回修改" -> { role=ENTERPRISE; task="补正重提"; }
            case "审核中" -> { role=REVIEW; task="quality".equals(kind)?"核对备案":"审核"+r.get("name"); }
            case "注销待确认" -> { role=CENTER; task="处理注销"; }
            case "处理中心确认" -> {
                if (pickup && !RegulationPolicy.determined(r)) { role=REVIEW; task="核查定性"; }
                else if (pickup && !Clearance.permitted(r)) { role=REVIEW; task="核验资质"; }
                else { role=CENTER; task=!pickup?"确认合同":r.containsKey("repliedAt")?"受理派车":"回复作业时间"; }
            }
            case "待转移" -> {
                if (!RegulationPolicy.determined(r)) { role=REVIEW; task="核查定性"; }
                else if (!Clearance.permitted(r)) { role=REVIEW; task="核验资质"; }
                else {
                    role="驾驶员";
                    task=switch(text(r.get("pickupStage"))) {
                        case "待接单" -> "确认接单";
                        case "已接单" -> "确认到达";
                        default -> WaterRecords.verifyBeforePhoto(r) && "已到达".equals(r.get("pickupStage"))
                                ? "核验类别与水量" : Clearance.photo(r)?"确认收水":"上传现场影像";
                    };
                }
            }
            case "转移中" -> { role=CENTER; task="确认接收"; }
            case "已接收" -> {
                if ("待企业确认".equals(r.get("billing"))) { role=ENTERPRISE; task="确认对账"; }
                else if (!"已确认".equals(r.get("billing"))) {
                    role=CENTER;
                    task=r.get("disposed")==null?"登记处理回执":Clearance.proofTime(r).isEmpty()?"回传处置凭证":"发起对账";
                    if (task.equals("发起对账") && r.get("evidence") instanceof Map<?,?> evidence
                            && !Boolean.TRUE.equals(evidence.get("closed"))) {
                        role="";
                        task="待补证或复核";
                    }
                }
            }
            default -> { }
        }
        String recipient=switch(role) {
            case REVIEW -> r.get("zone")+"分局";
            case ENTERPRISE -> text(r.get("company"));
            case CENTER -> text(r.get("destination"));
            case "驾驶员" -> text(r.get("driver"));
            default -> "";
        };
        boolean mine=actor!=null && !role.isEmpty() && (ADMIN.equals(actor.role()) || actor.role().equals(role)
                || (CENTER.equals(role) && WaterRecords.centerDispatcher(actor,r)));
        boolean waiting="审核中".equals(status) || ("处理中心确认".equals(status) && !r.containsKey("repliedAt"));
        boolean transferring=Set.of("处理中心确认","待转移","转移中").contains(status);
        r.putAll(map("taskRole",role,"taskLabel",task,"recipient",recipient,"mine",mine,
                "overdue",waiting && past(r,"dueDay"), "transferOverdue",transferring && past(r,"transferDueDay")));
        return r;
    }

    // Capture a late decision even when it closes the task and the live overdue flag disappears.
    static void timing(Map<String,Object> row, Map<String,Object> event, String action) {
        if (Set.of("approve","reject","reply").contains(action) && past(row,"dueDay")
                && (!row.containsKey("replyDay") || text(row.get("replyDay")).compareTo(text(row.get("dueDay")))>0)) {
            event.put("overdue",true);
            event.put("dueDay",row.get("dueDay"));
        }
        if ("receive".equals(action) && past(row,"transferDueDay")) {
            event.put("transferOverdue",true);
            event.put("transferDueDay",row.get("transferDueDay"));
        }
    }

    private static boolean past(Map<String,Object> row, String field) {
        String day=text(row.get(field));
        return !day.isEmpty() && TODAY.compareTo(day)>0;
    }
}
