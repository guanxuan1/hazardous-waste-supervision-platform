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
            row.putIfAbsent("firstSubmittedAt",c.now);
            row.putIfAbsent("firstSubmittedDay",TODAY);
            row.put("dueDay",due(TODAY,3));
            row.put("transferDueDay",due(TODAY,5));
        }
        var version=new LinkedHashMap<>(row);
        version.keySet().removeAll(Set.of("events","submissions","files","detached","priorPolicies","determinedBy","permitCheck",
                "authorizationData","authorizedBy"));
        version.put("status",waiting);
        version.put("files",history(row,"files").stream().map(file -> map("id",file.get("id"),
                "name",file.get("name"),"purpose",file.get("purpose"),"sha256",file.get("sha256"))).toList());
        history(row,"submissions").add(version);
    }

    // The contract is already authorised for this actor. Collect only the references of its own
    // outstanding tasks, including those not yet admitted or assigned a manifest number.
    public static Map<String,Object> describeContract(Map<String,Object> source,Actor actor,List<Map<String,Object>> records) {
        var row=describe(source,actor);
        if (!"agreement".equals(row.get("kind")) || !"注销待确认".equals(row.get("status"))) return row;
        var pending=WaterPlans.pendingPickups(records,row.get("id"));
        row.put("pendingPickups",pending);
        row.put("taskLabel",pending.isEmpty()?"收运已结清，确认合同注销":
                "注销待结清 "+pending.size()+" 笔 · "+String.join("、",pending));
        return row;
    }

    public static Map<String,Object> describe(Map<String,Object> source, Actor actor) {
        if (!WaterRecords.application(text(source.get("kind")))) return source;
        var r=new LinkedHashMap<>(source);
        String kind=text(r.get("kind")), status=text(r.get("status"));
        boolean pickup="pickup".equals(kind);
        boolean legacy=pickup && !r.containsKey("workflowVersion");
        if (legacy) r.put("legacyPickup",true);
        // Read evidence flags before projected attachments. Some roles may know completion, but not open the file.
        var evidence = r.get("evidence") instanceof Map<?,?> details ? details : null;
        boolean photo=pickup && (evidence==null ? Clearance.photo(r) : Boolean.TRUE.equals(evidence.get("photo")));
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
                else { role=CENTER; task=pickup?"受理收运":"确认合同"; }
            }
            case "待确认时段" -> { role=ENTERPRISE; task="确认时段"; }
            case "待调度" -> { role="调度员"; task="确认派车"; }
            case "待转移" -> {
                if (Boolean.TRUE.equals(r.get("waitingForStop"))) task="等待前站收运";
                else if (!RegulationPolicy.determined(r)) { role=REVIEW; task="核查定性"; }
                else if (!Clearance.permitted(r)) { role=REVIEW; task="核验资质"; }
                else if (Boolean.TRUE.equals(r.get("meterReviewPending"))) {
                    role=REVIEW; task="核查多源计量";
                }
                else if (r.containsKey("tripNo") && "已核验".equals(r.get("pickupStage"))
                        && r.get("handoverAt")==null && (photo || actor!=null && ENTERPRISE.equals(actor.role()))) {
                    role=ENTERPRISE; task="认可实测量";
                }
                else {
                    role="驾驶员";
                    task=switch(text(r.get("pickupStage"))) {
                        case "待接单" -> "确认接单";
                        case "已接单" -> "确认到达";
                        default -> WaterMetering.active(r) && "已到达".equals(r.get("pickupStage")) ? WaterMetering.task(r)
                                : WaterRecords.verifyBeforePhoto(r) && "已到达".equals(r.get("pickupStage"))
                                ? "核验类别与水量" : photo?"确认收水":"上传现场影像";
                    };
                }
            }
            case "转移中" -> {
                if (Boolean.FALSE.equals(r.get("tripReady"))) task="等待全车收运";
                else if (r.containsKey("stopIndex") && !"1".equals(text(r.get("stopIndex")))) task="同车接收";
                else if (WaterMetering.active(r) && !r.containsKey("factoryAt")) { role="驾驶员"; task="到厂打卡"; }
                else { role=CENTER; task=r.get("transferIssues") instanceof List<?> issues && !issues.isEmpty()
                        ? "复查移交清单":"确认整车接收"; }
            }
            case "已接收" -> {
                if ("对账待核实".equals(r.get("billing"))) { role=CENTER; task="核实对账异议"; }
                else if ("待企业确认".equals(r.get("billing"))) { role=ENTERPRISE; task="确认对账"; }
                else if (r.containsKey("stopIndex") && !"1".equals(text(r.get("stopIndex")))
                        && text(r.get("receipt")).isEmpty()) task="等待同车回执";
                else if (!"已确认".equals(r.get("billing"))) {
                    role=CENTER;
                    boolean proof=evidence==null ? !Clearance.proofTime(r).isEmpty() : !text(evidence.get("proofAt")).isEmpty();
                    task=WaterMetering.active(r) && !r.containsKey("processingAt") ? "开始处理"
                            : r.containsKey("processingDraft")?"继续填写处理结果"
                            : r.get("disposed")==null?"登记处理结果":proof?"发起对账":"回传处置凭证";
                    if (task.equals("发起对账") && evidence!=null
                            && !Boolean.TRUE.equals(evidence.get("closed"))) {
                        role="";
                        task="待补证或复核";
                    }
                }
            }
            default -> { }
        }
        // Historical weigh-ins can lack archived documents. Keep the physical status and route each gap
        // only to the position that can actually supply it, independently of the center's normal work.
        if (legacy && actor!=null && Set.of("转移中","已接收").contains(status) && !"已确认".equals(r.get("billing"))) {
            if (REVIEW.equals(actor.role()) && (!RegulationPolicy.determined(r) || !Clearance.permitted(r))) {
                role=REVIEW;
                task=RegulationPolicy.determined(r)?"核验资质":"核查定性";
            } else if ("驾驶员".equals(actor.role()) && !photo) {
                role="驾驶员";
                task="补传现场影像";
            }
        }
        String recipient=switch(role) {
            case REVIEW -> r.get("zone")+"分局";
            case ENTERPRISE -> text(r.get("company"));
            case CENTER -> text(r.get("destination"));
            case "调度员" -> "产业中心";
            case "驾驶员" -> text(r.get("driver"));
            default -> "";
        };
        boolean mine=actor!=null && !role.isEmpty() && (ADMIN.equals(actor.role()) || actor.role().equals(role)
                && (!"调度员".equals(role) || text(actor.companyId()).isEmpty() || Boolean.TRUE.equals(r.get("canDispatch"))));
        boolean waiting="审核中".equals(status) || ("处理中心确认".equals(status) && !r.containsKey("repliedAt"));
        boolean transferring=Set.of("处理中心确认","待确认时段","待调度","待转移","转移中").contains(status);
        r.putAll(map("taskRole",role,"taskLabel",task,"recipient",recipient,"mine",mine,
                "overdue",waiting && past(r,"dueDay"), "transferOverdue",transferring && past(r,"transferDueDay")));
        if (pickup) DispatchChanges.inbox(r,actor);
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
