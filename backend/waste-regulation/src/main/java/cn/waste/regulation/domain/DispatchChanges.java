package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import java.util.*;
import static cn.waste.regulation.domain.Dossiers.*;
import static cn.waste.regulation.domain.Values.*;

/** Adjustment state belongs to the original manifest. Occupancy is determined by its status, not by a second queue. */
final class DispatchChanges {
    private static final Set<String> COMMANDS=Set.of("planRoute","reschedulePickup","terminatePickup",
            "confirmAdjustment","declineAdjustment","cancelDispatch","confirmCancel","declineCancel",
            "reassignPickup","ackRoute","departPickup");

    private DispatchChanges() {}

    static boolean command(Change c,Map<String,Object> r) {
        if (!KEY.equals(c.key) || !COMMANDS.contains(c.action)) return false;
        require(r!=null && "pickup".equals(r.get("kind")),"请选择原收运联单",409);
        switch(c.action) {
            case "planRoute" -> plan(c,r);
            case "reschedulePickup","terminatePickup" -> request(c,r);
            case "confirmAdjustment","declineAdjustment" -> confirm(c,r);
            case "cancelDispatch" -> cancelRequest(c,r,false);
            case "confirmCancel","declineCancel","reassignPickup" -> reallocate(c,r);
            case "ackRoute","departPickup" -> TripUpdate.drive(c,r);
            default -> throw new RuleViolation(400,"无效调度操作");
        }
        return true;
    }

    static void inbox(Map<String,Object> row,Actor actor) {
        if (actor==null) return;
        boolean manager=Boolean.TRUE.equals(row.get("canManageTransport")) || TransportFeedback.manages(actor);
        String label="", role="", recipient="";
        if ("待调度".equals(row.get("status"))) {
            if (row.containsKey("adjustmentType")) {
                label="确认"+row.get("adjustmentType");
                recipient=text(row.get("destination"));
                role=CENTER;
            } else if (row.containsKey("adjustmentBlocked")) {
                label="改期收运";
                recipient=text(row.get("company"));
                role=ENTERPRISE;
            }
        }
        if (row.containsKey("cancelReasons") && manager) {
            role="调度员";
            recipient="产业中心";
            label="确认取消本次";
        }
        if ("驾驶员".equals(actor.role()) && row.containsKey("meteringVersion")) {
            if (row.containsKey("routeNotice")) label="查收新站序";
            else if (Boolean.TRUE.equals(row.get("departurePending")))
                label=Boolean.TRUE.equals(row.get("hasNextStop"))?"前往下一站":"驶往处置中心";
            if (!label.isEmpty()) {
                role="驾驶员";
                recipient=text(row.get("driver"));
            }
        }
        if (!label.isEmpty()) row.putAll(map("taskRole", role, "taskLabel", label, "recipient",recipient, "mine",
                role.equals(actor.role()) || "调度员".equals(role) && manager || ADMIN.equals(actor.role())));
    }

    static void recheck(Change c,Map<String,Object> r) {
        WaterRecords.link(c,r,"pickup",true);
        WaterRecords.checkDate(c,r);
        if (r.containsKey("workflowVersion")) WaterForms.checkStation(c,r);
        Clearance.requireReady(c.snapshot(),r);
    }

    private static void manage(Change c) {
        require(TransportFeedback.manages(c.actor),"请由产业中心管理员核对并操作",403);
    }

    private static void plan(Change c,Map<String,Object> r) {
        manage(c);
        require("待调度".equals(r.get("status")),"当前联单已撤出编排",409);
        recheck(c,r);
        var draft=WaterTrips.prepare(c,r,c.fields,false,null);
        var plan=new LinkedHashMap<String,Object>();
        if (draft.get("routeSummary") instanceof Map<?,?> summary)
            summary.forEach((key,value)->plan.put(text(key),value));
        for (String name:List.of("estimatedVolume","volumeSource","tripNo"))
            if (draft.containsKey(name)) plan.put(name,draft.get(name));
        plan.put("operator",c.actor.name());
        plan.put("plannedAt",c.now);
        r.put("routePlan",plan);
        c.event(r,"选定调度方案","待确认派车 · "+draft.get("plate")+" · "+draft.get("driver"));
    }

    private static void request(Change c,Map<String,Object> r) {
        c.allow(ENTERPRISE);
        boolean end="terminatePickup".equals(c.action);
        require("待调度".equals(r.get("status")) && !r.containsKey("adjustmentType"),
                "请勿重复提交，只有未下发或已取消本次的联单可以调整",409);
        require(!end || !r.containsKey("firstDispatchAt"),"已派车的联单只能改期",409);
        if (!end) {
            String day=validDate(c.fields.get("workDay"));
            String slot=mandatory(c.fields.get("workSlot"),"新作业时段");
            WaterForms.checkSlot(slot);
            require(day.compareTo(TODAY)>=0,"改期日期不能早于业务日");
            require(!day.equals(r.get("workDay")) || !slot.replace('-', '–').equals(WaterTrips.slot(r))
                    || r.containsKey("adjustmentBlocked"), "请选择不同的时段");
            r.putAll(map("adjustmentDay",day,"adjustmentSlot",slot));
        }
        String type=end?"终止":"改期";
        r.putAll(map("adjustmentType",type,"adjustmentNote",mandatory(c.note,"申请原因"),
                "adjustmentAt",c.now,"adjustmentBy",c.actor.name(),
                "previousDay",r.get("workDay"),"previousSlot",r.get("workSlot")));
        c.event(r,end?"申请不再收运":"申请改期收运",end?c.note:r.get("adjustmentDay")+" "+r.get("adjustmentSlot")+" · "+c.note);
    }

    private static void confirm(Change c,Map<String,Object> r) {
        c.allow(CENTER);
        require("待调度".equals(r.get("status")) && r.containsKey("adjustmentType"),
                "该调整已办理或已派车，不能再次确认",409);
        if ("declineAdjustment".equals(c.action)) {
            expireRequest(c,r,"退回调整 · "+mandatory(c.note,"退回原因"));
            return;
        }
        String type=text(r.get("adjustmentType"));
        String summary="确认"+type;
        if ("终止".equals(type)) {
            require(!r.containsKey("firstDispatchAt"),"首次派车已经生效，不可终止",409);
            r.putAll(map("terminatedAt",c.now,"terminatedBy",c.actor.name(),"status","已终止"));
            r.remove("adjustmentBlocked");
        } else {
            r.putAll(map("workDay",r.get("adjustmentDay"),"workSlot",r.get("adjustmentSlot")));
            try {
                recheck(c,r);
                r.remove("adjustmentBlocked");
            } catch (RuleViolation e) {
                r.put("adjustmentBlocked",e.getMessage());
                summary+=" · 暂停派车 · "+e.getMessage();
            }
            summary+=" · "+r.get("workDay")+" "+r.get("workSlot");
        }
        r.remove("routePlan");
        WaterPapers.revision(r);
        expireRequest(c,r,summary);
    }

    static void expireRequest(Change c,Map<String,Object> r,String result) {
        if (!r.containsKey("adjustmentType")) return;
        var adjustment=map("id","BG-"+r.get("id")+"-"+(c.snapshot().version()+1),"day",TODAY,"at",c.now,
                "type",r.get("adjustmentType"),"reason",r.get("adjustmentNote"),"requestedBy",r.get("adjustmentBy"),
                "previousDay",r.get("previousDay"),"previousSlot",r.get("previousSlot"),
                "requestedAt",r.get("adjustmentAt"),"workDay",r.get("adjustmentDay"),"workSlot",r.get("adjustmentSlot"),
                "result",result,"operator",c.actor.name());
        history(r,"adjustmentHistory").add(adjustment);
        r.keySet().removeAll(Set.of("adjustmentType","adjustmentBy","adjustmentAt","adjustmentDay","adjustmentSlot","adjustmentNote","previousDay","previousSlot"));
        c.event(r,"收运申请调整",result);
    }

    private static void available(Change c,Map<String,Object> r) {
        require("待转移".equals(r.get("status")) && r.get("tripNo")!=null && r.get("dispatchId")!=null
                && r.get("pumpingAt")==null && r.get("verifiedAmount")==null && r.get("collected")==null,
                "已开始接水或不在执行中，不可取消或改派",409);
        require(Objects.equals(c.fields.get("dispatchId"),r.get("dispatchId")),"原派车已变更，请从当前任务办理",409);
    }

    static void cancelRequest(Change c,Map<String,Object> r,boolean driver) {
        c.allow(driver?"驾驶员":ENTERPRISE);
        available(c,r);
        if (driver) require(Objects.equals(c.actor.name(),r.get("driver")) && !Boolean.TRUE.equals(r.get("waitingForStop")),
                "仅本人当前站点可报告",403);
        var reasons=history(r,"cancelReasons");
        String role=driver?"驾驶员":"企业经办人";
        require(reasons.stream().noneMatch(a->role.equals(a.get("source"))),"同一次派车已提交，请查看原申请",409);
        String reason=mandatory(c.note,"取消原因");
        var item=map("dispatchId",r.get("dispatchId"),"source",role,"time",c.now,"note",reason);
        if (driver) item.put("location",text(c.fields.get("location")));
        reasons.add(item);
        c.event(r,driver?"报告无法收水":"申请取消本次",reason);
    }

    static void lock(Change c,Map<String,Object> row) {
        closeCancellation(c,row,"已接水，取消未生效");
    }

    private static void closeCancellation(Change c,Map<String,Object> row,String result) {
        if (!row.containsKey("cancelReasons")) return;
        var data=map("dispatchId",row.get("dispatchId"),"result",result,
                "reasons",row.remove("cancelReasons"),"at",c.now);
        history(row,"cancellationHistory").add(data);
        c.event(row,"取消申请处理",result);
    }

    private static void reallocate(Change c,Map<String,Object> r) {
        manage(c);
        available(c,r);
        boolean transfer="reassignPickup".equals(c.action);
        if (!transfer) require(r.containsKey("cancelReasons"),"没有待核实的取消申请",409);
        if ("declineCancel".equals(c.action)) {
            closeCancellation(c,r,"继续收运 · "+mandatory(c.note,"核实说明"));
            return;
        }
        String reason=transfer?mandatory(c.note,"改派原因"):text(history(r,"cancelReasons").getFirst().get("note"));
        if (transfer) require(!text(r.get("plate")).equals(text(c.fields.get("plate"))),"请选择另一辆车",409);
        String oldTrip=text(r.get("tripNo"));
        var previous=WaterTrips.stops(c,r);
        String id="TZ-"+r.get("id")+"-"+(c.snapshot().version()+1);
        var adjustment=map("id",id,"day",TODAY,"at",c.now,"operator",c.actor.name(),"dispatchId",r.get("dispatchId"),
                "type",transfer?"改派":"取消本次","from",oldTrip,"plate",r.get("plate"),"arrival",r.get("arrivedAt"),
                "departure",r.get("departedAt"),"reason",reason);
        var oldOrder=TripUpdate.order(previous);
        var remaining=new ArrayList<>(previous);
        remaining.remove(r);
        boolean accepted=r.containsKey("acceptedAt");
        String fromPlate=text(r.get("plate"));
        String replace=text(c.fields.get("replacementId"));
        var former=map("id",r.get("id"),"station",r.get("station"),"arrival",r.get("arrivedAt"));
        if (r.get("departFrom") instanceof Map<?,?> pending) {
            former=map("id",pending.get("id"),"station",pending.get("station"),"arrival",pending.get("arrival"));
        }
        Map<String,Object> replacement=null;
        if (transfer) {
            recheck(c,r);
            var destination=TripUpdate.prepareMove(c,r);
            closeCancellation(c,r,"已改派，原取消申请关闭");
            TripUpdate.install(c,r,destination);
            WaterTrips.publishOrder(c,r);
            adjustment.put("to",r.get("tripNo"));
            c.event(r,"改派站点",reason+" · "+fromPlate+" → "+r.get("plate"));
        } else {
            if (!replace.isEmpty()) {
                try {
                    var target=c.get(KEY,replace);
                    require(target!=r && "pickup".equals(target.get("kind")) && "待调度".equals(target.get("status"))
                            && !target.containsKey("adjustmentType") && !target.containsKey("adjustmentBlocked")
                            && Objects.equals(target.get("workDay"),r.get("workDay"))
                            && Objects.equals(target.get("destination"),r.get("destination"))
                            && Objects.equals(target.get("waterType"),r.get("waterType"))
                            && !Boolean.FALSE.equals(target.get("shareAllowed")),"补位联单已占用或条件不符",409);
                    var copy=new LinkedHashMap<>(target);
                    recheck(c,copy);
                    var fields=new LinkedHashMap<>(c.fields);
                    fields.put("plate",fromPlate);
                    fields.put("tripNo",oldTrip);
                    var candidate=WaterTrips.prepare(c,copy,fields,true,r);
                    if (accepted) candidate.putAll(map("acceptedAt",r.get("acceptedAt"),"pickupStage","已接单"));
                    TripUpdate.install(c,target,candidate);
                    replacement=target;
                    remaining.add(target);
                    adjustment.put("supplemented",true);
                    history(target,"adjustmentHistory").add(map("type","补位","id",id,"day",TODAY,"at",c.now,
                            "tripNo",oldTrip,"operator",c.actor.name(),"reason","同车核载、罐容、时段复查通过"));
                    c.event(target,"补位加站",oldTrip+" · "+fromPlate);
                } catch (RuleViolation failure) {
                    adjustment.put("supplementFailure",failure.getMessage());
                    c.event(r,"补位未生效","候选已变化或运力不符，已保留取消结果");
                }
            }
            closeCancellation(c,r,"已取消本次，保留预占");
            WaterPapers.revision(r);
            TripUpdate.detach(r);
            r.put("status","待调度");
            if (text(r.get("workDay")).compareTo(TODAY)<0) r.put("adjustmentBlocked","作业日期已过，请改期");
            c.event(r,"取消本次生效",reason+" · "+oldTrip);
        }
        history(r,"adjustmentHistory").add(adjustment);
        String result=TripUpdate.resequence(c,remaining,id,accepted,former,replacement);
        adjustment.put("result",result);
        history(r,"dispatchHistory").add(map("id",id,"before",oldOrder,"after",TripUpdate.order(remaining),
                "replacement",replacement==null?"":replacement.get("id"),"tripNo",oldTrip,"result",result));
        c.event(r,"原车处理",result);
    }
}
