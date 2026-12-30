package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Dossiers.*;
import static cn.waste.regulation.domain.Values.*;

/** A driver acts on the latest effective order only. Acknowledgement never fabricates an arrival or departure. */
final class TripUpdate {
    private TripUpdate() {}

    static List<Object> order(List<Map<String,Object>> rows) {
        return rows.stream().map(s -> s.get("id")).toList();
    }

    static void detach(Map<String,Object> r) {
        WaterMetering.resetStation(r);
        r.keySet().removeAll(Set.of("plate","driver","driverId","driverCompany","tripNo","stopIndex",
                "assignedAt","scheduledArrival","dispatchId","acceptedAt","arrivedAt","arrivalDay","pickupStage","pickupFlowVersion",
                "routePlan","routeNotice","routeSummary","tripReady","waitingForStop","estimatedVolume","volumeSource",
                "volumeChecked","departFrom","departurePending","departedAt","hasNextStop","toFactoryAt","adjustmentBlocked"));
    }

    static Map<String,Object> prepareMove(Change c,Map<String,Object> r) {
        var copy=new LinkedHashMap<>(r);
        detach(copy);
        copy.remove("cancelReasons");
        copy.put("status","待调度");
        return WaterTrips.prepare(c,copy,c.fields,false,null);
    }

    static void install(Change c,Map<String,Object> target,Map<String,Object> allocated) {
        WaterPapers.revision(target);
        detach(target);
        allocated.remove("paperVersion");
        target.putAll(allocated);
        target.remove("routePlan");
        target.put("status","待转移");
        c.touch(KEY,target);
    }

    static String resequence(Change c,List<Map<String,Object>> rows,String id,boolean accepted,
                             Map<String,Object> removed,Map<String,Object> replacement) {
        if (rows.isEmpty()) return "空车结束";
        refreshRoute(c,rows);
        int index=0;
        Map<String,Object> head=null, last=null;
        for (var s:rows) {
            s.put("stopIndex",++index);
            s.remove("routeNotice");
            if (s.get("collected")!=null) {
                last=s;
            } else {
                if (head==null) head=s;
                s.put("waitingForStop",s!=head || s.containsKey("departFrom") || last!=null && !last.containsKey("departedAt"));
            }
            c.touch(KEY,s);
        }
        if (last!=null && !last.containsKey("departedAt"))
            last.putAll(map("departurePending",true,"hasNextStop",head!=null));
        // A driver physically at a station that was just removed can leave it. A change en route never
        // fabricates another departure, and the factory clock always uses the last collected station.
        if (head!=null && removed.get("arrival")!=null)
            head.putAll(map("departFrom",removed,"departurePending",true,"hasNextStop",true,"waitingForStop",true));
        String result=head!=null?"继续收运，第 "+head.get("stopIndex")+" 站 · "+head.get("station"):"驶往处置中心";
        if (head==null && last!=null && last.containsKey("departedAt")) factory(c,rows,last);
        if (accepted) {
            var current=last!=null && !last.containsKey("departedAt")?last:head!=null?head:last;
            String message="转出 "+removed.get("id")+(replacement==null?"":"，补位 "+replacement.get("id"))+"，"+result;
            current.put("routeNotice",map("id",id,"summary",message,"at",c.now));
            history(current,"routeNotices").add(map("id",id,"summary",message,"at",c.now));
            c.event(current,"下发新站序",message);
        }
        return result;
    }

    private static void refreshRoute(Change c,List<Map<String,Object>> rows) {
        for (var s:rows) {
            s.remove("routeSummary");
            if (!s.containsKey("arrivedAt")) s.remove("scheduledArrival");
        }
        try {
            var vehicle=c.get("vehicles",text(rows.getFirst().get("plate")),"plate");
            var route=DispatchRoute.describe(c,rows,vehicle);
            if (route.get("order") instanceof List<?> points) {
                for (int index=0;index<points.size();index++) {
                    var s=rows.get(index);
                    if (!s.containsKey("arrivedAt") && points.get(index) instanceof Map<?,?> stop)
                        s.put("scheduledArrival",stop.get("eta"));
                    s.put("routeSummary",route);
                }
            }
        } catch (RuleViolation e) {
            // A stale schedule cannot undo a cancellation. Discard its estimates and notify dispatch.
            c.event(rows.getFirst(),"站序待复核",e.getMessage());
        }
    }

    private static void factory(Change c,List<Map<String,Object>> rows,Map<String,Object> last) {
        for (var s:rows) {
            require(s.get("collected")!=null,"尚有站点未完成",409);
            s.putAll(map("toFactoryAt",last.get("departedAt"),"tripReady",true));
            c.touch(KEY,s);
        }
    }

    static void drive(Change c,Map<String,Object> r) {
        c.allow("驾驶员");
        require(c.actor.name().equals(r.get("driver")) && r.get("acceptedAt")!=null
                && r.get("factoryAt")==null && Set.of("待转移","转移中").contains(r.get("status")),
                "当前任务已失效或不属于本人",403);
        var trip=WaterTrips.stops(c,r);
        boolean acknowledge="ackRoute".equals(c.action);
        boolean depart=!acknowledge || Boolean.TRUE.equals(c.fields.get("depart"));
        if (acknowledge) {
            require(r.get("routeNotice") instanceof Map<?,?> update
                    && Objects.equals(update.get("id"),c.fields.get("noticeId")),"站序已更新或已查收",409);
            history(r,"routeReceipts").add(map("id",c.fields.get("noticeId"),"time",c.now,"driver",c.actor.name()));
            r.remove("routeNotice");
            c.event(r,"查收新站序",text(c.fields.get("noticeId")));
        }
        if (!depart) return;
        require(trip.stream().noneMatch(s->s.containsKey("routeNotice")),"请先查收新站序",409);
        if (r.get("departFrom") instanceof Map<?,?> former) {
            history(r,"stationDepartures").add(map("at",c.now,"driver",c.actor.name(),"station",former.get("station"),
                    "removed",former.get("id"),"arrivedAt",former.get("arrival"),"tripNo",r.get("tripNo")));
            r.keySet().removeAll(Set.of("departFrom","departurePending","hasNextStop","waitingForStop"));
            c.event(r,"离开取消或转出站，前往下一站","第 "+r.get("stopIndex")+" 站");
            return;
        }
        require("转移中".equals(r.get("status")) && r.get("collected")!=null
                && Boolean.TRUE.equals(r.get("departurePending")) && r.get("departedAt")==null,
                "尚未完成本站作业或已离站",409);
        int index=decimal(r.get("stopIndex")).intValue();
        r.put("departedAt",c.now);
        r.remove("departurePending");
        if (index<trip.size()) {
            var next=trip.get(index);
            next.remove("waitingForStop");
            c.touch(KEY,next);
            c.event(r,"前往下一站","第 "+(index+1)+" 站");
        } else {
            factory(c,trip,r);
            c.event(r,"驶往处置中心",text(r.get("destination")));
        }
    }
}
