package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import java.util.ArrayList;
import java.util.Map;
import java.util.Set;
import static cn.waste.regulation.domain.Values.*;

/** Driver observations and operations decisions stay attached to the original station and trip. */
public final class TransportFeedback {
    private static final String CENTER = "产业中心";
    private static final String OBJECTION = "收水交接异议";
    private static final Set<String> TYPES = Set.of("无法收水", "类别不符", "路线偏离", "异常停留", "车辆故障", "其他运输异常");

    private TransportFeedback() {}

    // This is a driver's check-in, not a reading from the vehicle tracking system.
    static void checkIn(Change c, Map<String,Object> row, String fieldName) {
        if (!c.fields.containsKey("match") && !c.fields.containsKey("position") && !c.fields.containsKey("exception"))
            return; // Existing desktop clients only submit the arrival action.
        require("驾驶员".equals(c.role) && c.actor.name().equals(row.get("driver")),
                "仅获派驾驶员可登记地点",403);
        String match = text(c.fields.getOrDefault("match","地点相符"));
        require(Set.of("地点相符","地点不符").contains(match),"请核对地点");
        var result = map("at",c.now,"by",c.actor.id(),"dispatchId",row.get("dispatchId"),
                "tripNo",row.get("tripNo"),"source","人工核对","match",match);
        Object raw = c.fields.get("position");
        if (raw != null) {
            require(raw instanceof Map<?,?>,"请核对定位数据");
            var point = (Map<?,?>)raw;
            for (var field : java.util.List.of("latitude","longitude")) {
                require(point.get(field) instanceof Number,"请同时提交经纬度");
                var value = decimal(point.get(field));
                int limit = "latitude".equals(field) ? 90 : 180;
                require(value.abs().compareTo(java.math.BigDecimal.valueOf(limit)) <= 0,"经纬度超出范围");
                result.put(field,value.setScale(6,java.math.RoundingMode.HALF_UP));
            }
            result.put("source","WGS84");
        }
        String issue = text(c.fields.get("exception"));
        require(issue.length() <= 500, "地点异常说明最多 500 字");
        if ("地点不符".equals(match)) mandatory(issue,"地点异常说明");
        if (!issue.isEmpty()) result.put("exception",issue);
        row.put(fieldName,result);
    }

    static boolean command(Change c, Map<String,Object> pickup) {
        if (!"dossiers".equals(c.key) || !Set.of("reportTransport","reviewTransport","trackTransport","trackPosition").contains(c.action)) return false;
        require(pickup != null && "pickup".equals(pickup.get("kind")), "请选择有效收运任务", 409);
        if ("trackPosition".equals(c.action)) position(c,pickup);
        else if (!"reviewTransport".equals(c.action)) report(c, pickup);
        else review(c, pickup);
        return true;
    }

    private record Period(String start,String end) {}

    private static Period period(Change c) {
        String day=validDate(mandatory(c.fields.get("day"),"记录日期"));
        String time=mandatory(c.fields.get("time"),"记录时间");
        String end=text(c.fields.get("endTime"));
        if (end.isEmpty()) end=time;
        String pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]";
        require(day.compareTo(TODAY)<=0 && time.matches(pattern) && end.matches(pattern)
                && end.compareTo(time)>=0,"请核对发生时段");
        return new Period(day+" "+time,day+" "+end);
    }

    private static Map<String,Object> point(Change c,Map<String,Object> row,String id) {
        String trip=text(row.get("tripNo"));
        return WaterTrips.stops(c,row).stream().filter(stop->stop.get("positionLog") instanceof java.util.List<?>)
                .flatMap(stop->history(stop,"positionLog").stream())
                .filter(p->trip.equals(p.get("tripNo")) && id.equals(p.get("trackId"))).findFirst().orElse(null);
    }

    // A gap is an explicit observation, never an inferred stop or a substitute for a scale reading.
    private static void position(Change c,Map<String,Object> row) {
        require(manages(c.actor),"仅产业中心管理岗位可登记车辆定位",403);
        require(Set.of("待转移","转移中").contains(row.get("status")) && row.containsKey("tripNo")
                && !Boolean.TRUE.equals(row.get("waitingForStop")) && !row.containsKey("factoryAt"),
                "请选择执行中的车次",409);
        String id=mandatory(c.fields.get("trackId"),"轨迹记录编号");
        require(point(c,row,id)==null,"该车次已登记此轨迹编号",409);
        var period=period(c);
        String status=mandatory(c.fields.get("signal"),"定位状态");
        require(Set.of("正常定位","轨迹缺段").contains(status),"请选择定位状态");
        boolean gap="轨迹缺段".equals(status);
        if (gap) require(period.end().compareTo(period.start())>0,"请登记缺段的起止时间");
        String location=gap?"":mandatory(c.fields.get("location"),"车辆位置");
        history(row,"positionLog").add(map("tripNo",row.get("tripNo"),"plate",row.get("plate"),
                "driver",row.get("driver"),"trackId",id,"from",period.start(),"until",period.end(),
                "signal",status,"location",location,"note",c.note,"recordedAt",c.now,"operator",c.actor.name()));
        c.event(row,"登记车辆定位",status);
    }

    // AccessPolicy verifies the driver's employer and assignment before invoking this command.
    private static void report(Change c, Map<String,Object> r) {
        boolean track="trackTransport".equals(c.action);
        if (track) require(manages(c.actor),"仅产业中心管理岗位可登记定位预警",403);
        else require("驾驶员".equals(c.role) && c.actor.name().equals(r.get("driver")), "仅获派驾驶员可上报", 403);
        require(Set.of("待转移", "转移中").contains(r.get("status")) && !Boolean.TRUE.equals(r.get("waitingForStop")),
                "仅当前站点或在途任务可以上报", 409);
        String type = mandatory(c.fields.get("type"), "异常类型");
        require(TYPES.contains(type), "请选择有效异常类型");
        if (track) require(Set.of("路线偏离","异常停留").contains(type),"请核对定位预警类型");
        if ("无法收水".equals(type)) { DispatchChanges.cancelRequest(c,r,true); return; }
        if (Set.of("无法收水","类别不符").contains(type))
            require(r.get("collected") == null && !r.containsKey("pumpingAt") && !"已核验".equals(r.get("pickupStage")), "本站已有计量记录，请报告运输异常", 409);
        var period=period(c);
        String at=period.start(),until=period.end();
        if (track) {
            String id=mandatory(c.fields.get("trackId"),"轨迹记录编号");
            var p=point(c,r,id);
            require(p!=null && "正常定位".equals(p.get("signal")) && text(p.get("from")).compareTo(until)<=0
                    && text(p.get("until")).compareTo(at)>=0,"请关联本车次同一时段有效的定位记录，轨迹缺段须单独核实",409);
        }
        String place = mandatory(c.fields.get("location"), "发生地点");
        String reason = mandatory(c.note, "现场情况");
        String trip = text(r.get("tripNo"));
        String origin=track?"定位预警（登记）":"驾驶员上报";
        var statement=map("origin",origin,"from",at,"until",until,"location",place,"description",reason,
                "reference",track?mandatory(c.fields.get("trackId"),"轨迹记录编号"):"","plate",r.get("plate"),
                "tripNo",trip,"reportedAt",c.now,"operator",c.actor.name());
        for (var event : c.rows("alerts")) {
            boolean same = c.id.equals(event.get("source")) || (!trip.isEmpty() && trip.equals(event.get("tripNo")));
            if (!same || !type.equals(event.get("type")) || event.get("occurredAt")==null) continue;
            String start=text(event.get("occurredAt")), last=text(event.getOrDefault("endedAt",start));
            if (start.compareTo(until)>0 || at.compareTo(last)>0) continue;
            var reports=history(event,"transportEvidence");
            if (reports.isEmpty()) reports.add(map("origin","驾驶员上报","from",start,"until",last,
                    "location",event.get("location"),"description",event.get("reason")));
            require(reports.stream().noneMatch(s->origin.equals(s.get("origin"))),
                    "该车次同一时段的同源异常已登记，请查看原记录",409);
            reports.add(statement);
            if (at.compareTo(start)<0) event.put("occurredAt",at);
            if (until.compareTo(last)>0) event.put("endedAt",until);
            c.touch("alerts",event);
            c.event(event,"合并"+origin,at+" · "+place+" · "+reason);
            c.event(r,"合并运输异常证据",event.get("id")+" · "+origin);
            return;
        }
        var event = c.add("alerts", map("name", type, "type", type, "level", "中风险", "company", r.get("company"),
                "zone", r.get("zone"), "batch", "", "source", c.id, "tripNo", trip, "plate", r.get("plate"),
                "location", place, "occurredAt", at, "reason", reason, "owner", CENTER, "handling", CENTER,
                "status", "待核查", "events", new ArrayList<>()));
        event.put("endedAt",until);
        history(event,"transportEvidence").add(statement);
        c.event(event, origin, at + " · " + place + " · " + reason);
        c.event(r, "上报" + type, event.get("id") + " · " + at + " · " + place);
    }

    public static boolean manages(Actor actor) {
        return "platform".equals(actor.type()) && (ADMIN.equals(actor.role()) || "运维员".equals(actor.role())
                || (LoginAccount.cityDispatch(actor.role(), actor.company()) && text(actor.companyId()).isEmpty()));
    }

    private static void review(Change c, Map<String,Object> r) {
        require(manages(c.actor), "仅产业中心管理岗位可核实", 403);
        var event = c.get("alerts", mandatory(c.fields.get("incidentId"), "异常编号"));
        require(c.id.equals(event.get("source")), "异常与当前联单不符", 403);
        boolean objection = OBJECTION.equals(event.get("type")) && event.get("id").equals(r.get("handoverAlert"));
        boolean returned = objection && "待中心办结".equals(r.get("handoverReview")) && "已办结".equals(event.get("status"));
        require(returned || (CENTER.equals(event.get("handling")) && "待核查".equals(event.get("status"))),
                "该异常已处理或正在监管核查", 409);
        String decision = mandatory(c.fields.get("decision"), "处理方式");
        boolean transfer = "转环境局核查".equals(decision);
        require("核实办结".equals(decision) || (transfer && !returned), "请选择有效处理方式");
        String reason = mandatory(c.note, "核实依据与处理结果");
        if (transfer) {
            event.putAll(map("handling", "环境局", "owner", "", "referral", reason));
            if (objection) r.put("handoverReview", "待中心办结");
        } else {
            if (!returned) event.putAll(map("status","已办结","owner",c.actor.name(),"reviewedAt",c.now,
                    "reviewedBy", c.account, "conclusion", reason));
            if (objection) r.put("handoverReview", "已办结");
        }
        event.put("centerResult", reason);
        c.touch("alerts",event);
        c.event(event, decision, reason);
        c.event(r, decision, event.get("id") + " · " + reason);
    }
}
