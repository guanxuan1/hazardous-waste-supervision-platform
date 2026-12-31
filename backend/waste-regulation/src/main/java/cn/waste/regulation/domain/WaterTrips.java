package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;

import static cn.waste.regulation.domain.Dossiers.*;
import static cn.waste.regulation.domain.Values.*;

/** Dispatch and accounting share the same manifest rows and transaction. Group only by an explicit trip number. */
final class WaterTrips {
    private WaterTrips() {}

    static List<Map<String,Object>> stops(Change c, Map<String,Object> row) {
        String trip=text(row.get("tripNo"));
        if (trip.isEmpty()) return List.of(row);
        return c.rows(KEY).stream()
                .filter(r -> "pickup".equals(r.get("kind")) && trip.equals(r.get("tripNo")))
                .sorted(Comparator.comparingInt(r -> decimal(r.get("stopIndex")).intValue())).toList();
    }

    static void requireLoad(Change c,Map<String,Object> row,BigDecimal actual) {
        var vehicle=c.get("vehicles",mandatory(row.get("plate"),"运输车牌"),"plate");
        var load=actual;
        for (var stop:stops(c,row)) {
            if (Objects.equals(stop.get("id"),row.get("id"))) continue;
            load=load.add(mass(stop.getOrDefault("collected",stop.getOrDefault("verifiedAmount",stop.get("amount"))),"同车站点水量"));
        }
        require(load.compareTo(mass(vehicle.get("capacity"),"车辆核载"))<=0,"超出车辆剩余载重，请调整车次",409);
    }

    static String slot(Map<String,Object> stop) {
        String value=text(stop.get("workSlot"));
        return switch (value) {
            case "上午" -> "00:00–12:00";
            case "下午" -> "12:00–24:00";
            case "全天" -> "00:00–24:00";
            default -> value.replace('-', '–');
        };
    }

    private static boolean overlaps(String a,String b) {
        return a.length()!=11 || b.length()!=11 || (a.substring(0,5).compareTo(b.substring(6))<0
                && b.substring(0,5).compareTo(a.substring(6))<0);
    }

    // Weight is not a substitute for volume. Do not infer density from the waste category.
    private static void checkVolume(Map<String,Object> fields, Map<String,Object> row, Map<String,Object> vehicle,
                                    List<Map<String,Object>> trip, boolean supplement) {
        String capacity=text(vehicle.get("volume"));
        String source=text(fields.get("volumeSource"));
        if (capacity.isEmpty()) {
            require(!supplement && trip.isEmpty() && text(fields.get("estimatedVolume")).isEmpty() && source.isEmpty(),
                    "车辆未登记可用罐容，无法核对预计体积",409);
            row.put("volumeChecked",false);
            return;
        }
        BigDecimal estimate=mass(fields.get("estimatedVolume"),"本站预计体积");
        mandatory(source,"预计体积依据");
        BigDecimal total=estimate;
        for (var stop:trip) {
            require(Boolean.TRUE.equals(stop.get("volumeChecked")) && stop.get("estimatedVolume")!=null
                    && !text(stop.get("volumeSource")).isEmpty(),"同车站点缺少体积依据，请拆分车次",409);
            total=total.add(decimal(stop.get("estimatedVolume")));
        }
        require(total.compareTo(mass(capacity,"车辆可用罐容"))<=0,"同车预计体积超过车辆罐容，请调整车次",409);
        row.putAll(map("estimatedVolume",estimate,"volumeSource",source,"volumeChecked",true));
    }

    static void assign(Change c,Map<String,Object> row) {
        c.allow("调度员");
        require(ADMIN.equals(c.role) || c.delegatedDispatch() || text(c.actor.companyId()).isEmpty(),
                "请由产业中心确认派车",403);
        var candidate=prepare(c,row,c.fields,false,null);
        boolean first=!row.containsKey("firstDispatchAt");
        row.putAll(candidate);
        publishOrder(c,row);
        DispatchChanges.expireRequest(c,row,first?"首次派车已生效":"重新派车已生效");
        row.remove("routePlan");
        WaterPapers.revision(row);
    }

    static void publishOrder(Change c,Map<String,Object> row) {
        if (!(row.get("routeSummary") instanceof Map<?,?> route) || !(route.get("order") instanceof List<?> order)) return;
        int index=0;
        for (Object item:order) {
            if (!(item instanceof Map<?,?> entry)) continue;
            var stop=c.get(KEY,text(entry.get("manifest")));
            stop.put("stopIndex",++index);
            stop.put("waitingForStop",index>1);
            stop.put("scheduledArrival",entry.get("eta"));
            stop.put("routeSummary",route);
            c.touch(KEY,stop);
        }
    }

    // Work on a detached copy: an unsuccessful replacement must leave the cancellation intact.
    static Map<String,Object> prepare(Change c,Map<String,Object> original,Map<String,Object> fields,
                                      boolean supplement,Map<String,Object> skipped) {
        var row=new LinkedHashMap<>(original);
        Clearance.requireReady(c.snapshot(),row);
        String plate=mandatory(fields.get("plate"),"运输车牌");
        var vehicle=c.get("vehicles",plate,"plate");
        String day=text(row.get("workDay"));
        require(day.compareTo(TODAY)>=0,"作业日期已过，请改期后重新安排",409);
        require(!Boolean.TRUE.equals(vehicle.get("roadBlocked")) && !Boolean.TRUE.equals(row.get("roadBlocked")),
                "道路受限，请重新编排",409);
        if (vehicle.get("waterTypes") instanceof List<?> allowed && !allowed.isEmpty())
            require(allowed.contains(row.get("waterType")),"车辆许可类别不匹配",409);
        require("在线".equals(vehicle.get("status")) && text(vehicle.get("expiry")).compareTo(day)>=0,
                "车辆不在线或作业日资质失效",409);
        String from=text(vehicle.get("availableFrom")), to=text(vehicle.get("availableTo"));
        String interval=slot(row);
        require(from.isEmpty() && to.isEmpty() || !from.isEmpty() && !to.isEmpty() && interval.length()==11
                && interval.substring(0,5).compareTo(from)>=0 && interval.substring(6).compareTo(to)<=0,
                "作业时段超出车辆排班，请调整时段或车辆",409);
        String driver=mandatory(vehicle.get("driver"),"车辆档案中的驾驶员");
        var drivers=c.rows("people").stream().filter(p -> driver.equals(p.get("name")) && "驾驶员".equals(p.get("role"))).toList();
        require(drivers.size()==1 && "正常".equals(drivers.getFirst().get("status"))
                && text(drivers.getFirst().get("expiry")).compareTo(day)>=0,"驾驶员档案不唯一或资质无效",409);
        var person=drivers.getFirst();
        require(row.get("destination").equals(person.get("company")),"请选择承接单位的车辆与驾驶员",403);
        if (fields.containsKey("driver")) require(driver.equals(fields.get("driver")),"车牌与驾驶员不符",409);
        String requested=text(fields.get("tripNo"));
        var trip=requested.isEmpty()?List.<Map<String,Object>>of():stops(c,map("tripNo",requested))
                .stream().filter(stop -> stop!=skipped).toList();
        require(requested.isEmpty() || !trip.isEmpty() || supplement,"未找到可追加的车次",409);
        BigDecimal load=mass(row.get("amount"),"申请量");
        for (var stop:trip) {
            boolean open="待转移".equals(stop.get("status")) && "待接单".equals(stop.get("pickupStage"));
            boolean active=supplement && Set.of("待转移","转移中").contains(stop.get("status"))
                    && !stop.containsKey("factoryAt");
            require((open || active) && !Boolean.FALSE.equals(row.get("shareAllowed"))
                    && !Boolean.FALSE.equals(stop.get("shareAllowed"))
                    && plate.equals(stop.get("plate")) && driver.equals(stop.get("driver"))
                    && day.equals(stop.get("workDay"))
                    && row.get("destinationId").equals(stop.get("destinationId"))
                    && row.get("waterType").equals(stop.get("waterType")),"车次已接单或车辆、时段、去向、类别不一致",409);
            if (open) DispatchChanges.recheck(c,new LinkedHashMap<>(stop));
            load=load.add(decimal(stop.getOrDefault("collected",stop.get("amount"))));
        }
        require(load.compareTo(mass(vehicle.get("capacity"),"车辆核载"))<=0,"超出车辆剩余载重，请调整车次",409);
        require(c.rows(KEY).stream().noneMatch(other -> other!=skipped && !Objects.equals(other.get("id"),row.get("id")) && other.containsKey("tripNo")
                && (plate.equals(other.get("plate")) || driver.equals(other.get("driver")))
                && day.equals(other.get("workDay")) && overlaps(interval,slot(other))
                && !requested.equals(other.get("tripNo")) && Set.of("待转移","转移中").contains(other.get("status"))),
                "车辆或驾驶员时段已有任务，请选择已有车次或其他车辆与驾驶员",409);
        checkVolume(fields,row,vehicle,trip,supplement);
        String id="FC-"+row.get("id")+"-"+(c.snapshot().version()+1);
        String tripNo=requested.isEmpty()?"CC-"+row.get("id")+(row.containsKey("firstDispatchAt")?"-"+(c.snapshot().version()+1):""):requested;
        row.putAll(map("plate",plate,"driver",driver,"driverId",person.get("id"),"driverCompany",person.get("company"),
                "dispatchId",id,"tripNo",tripNo,"stopIndex",trip.size()+1,"meteringVersion",1,
                "tripReady",false,"pickupFlowVersion",3,"pickupStage","待接单","assignedAt",c.now));
        if (!trip.isEmpty()) row.put("waitingForStop",true);
        row.putIfAbsent("firstDispatchAt",c.now);
        var ordered=new ArrayList<>(trip);
        int index=trip.size();
        if (fields.containsKey("insertAt") && !supplement) {
            var position=quantity(fields.get("insertAt"),"编排站序",1,trip.size()+1);
            require(position.stripTrailingZeros().scale()<=0,"站序必须是整数");
            index=position.intValue()-1;
        }
        ordered.add(index,row);
        require(row.get("adjustmentBlocked")==null,"请先调整失效时段或资质，再派车",409);
        var route=DispatchRoute.describe(c,ordered,vehicle);
        row.put("routeSummary",route);
        return row;
    }

    static void driverStep(Change c,Map<String,Object> r) {
        c.allow("驾驶员");
        boolean accept="acceptPickup".equals(c.action);
        require("pickup".equals(r.get("kind")) && "待转移".equals(r.get("status"))
                && !Boolean.TRUE.equals(r.get("waitingForStop"))
                && (accept?"待接单":"已接单").equals(r.get("pickupStage")),"请按站序接单、到站，不能重复确认",409);
        if (!accept) require(!r.containsKey("routeNotice"),"请先查收新站序",409);
        if (!accept) require(text(r.get("workDay")).compareTo(TODAY)<=0,"未到作业日期，不能确认到达",409);
        for (var stop:accept?stops(c,r):List.of(r)) {
            Clearance.requireReady(c.snapshot(),stop);
            stop.put("pickupStage",accept?"已接单":"已到达");
            stop.put(accept?"acceptedAt":"arrivedAt",c.now);
            if (!accept) {
                stop.put("arrivalDay",TODAY);
                TransportFeedback.checkIn(c,stop,"siteCheckIn");
            }
            c.touch(KEY,stop);
            c.event(stop,accept?"驾驶员接单":"驾驶员到达",stop.get("plate")+" · "+stop.get("driver")+" · "+stop.get("company")+" "+c.note);
        }
    }

    static void finishStop(Change c,Map<String,Object> row) {
        if (!row.containsKey("tripNo")) return;
        if (row.containsKey("meteringVersion")) {
            row.put("departurePending",true);
            row.put("hasNextStop",decimal(row.get("stopIndex")).intValue()<stops(c,row).size());
            return;
        }
        var trip=stops(c,row);
        int index=decimal(row.get("stopIndex")).intValue();
        if (index<trip.size()) {
            var next=trip.get(index);
            next.remove("waitingForStop");
            c.touch(KEY,next);
        } else {
            for (var stop:trip) {
                stop.put("tripReady",true);
                c.touch(KEY,stop);
            }
        }
    }

    static void receive(Change c,Map<String,Object> row) {
        c.allow(CENTER);
        require("pickup".equals(row.get("kind")) && "转移中".equals(row.get("status")),"请按顺序确认整车接收",409);
        var trip=stops(c,row);
        WaterMetering.beforeReceive(c,row,trip);
        String day=validDate(c.fields.get("actualDay"));
        var actual=mass(c.fields.get("actual"),"整车实收量");
        String source=input(c,"sourceLabel","到厂称重凭证");
        if (c.fields.containsKey("plate")) require(row.get("plate").equals(c.fields.get("plate")),"到厂车辆不一致",409);
        if (c.fields.containsKey("actualType")) require(row.get("waterType").equals(c.fields.get("actualType")),"到厂废水类别与车次不符",409);
        if (trip.size()>1 || c.fields.containsKey("manifestIds")) {
            var expected=trip.stream().map(s -> s.get("id")).toList();
            require(c.fields.get("manifestIds") instanceof List<?> ids && ids.size()==expected.size() && ids.containsAll(expected),
                    "请检查移交清单是否漏单、含重复单或其他车次的联单",409);
        }
        String number="JS-"+trip.getFirst().get("id");
        for (var stop:trip) {
            require("转移中".equals(stop.get("status")) && stop.get("collected")!=null
                    && !Boolean.FALSE.equals(stop.get("tripReady")) && stop.get("receiveId")==null,
                    "仍有站点未完成收运或已接收，请核实移交清单",409);
            require(Objects.equals(stop.get("destination"),row.get("destination")) && Objects.equals(stop.get("plate"),row.get("plate"))
                    && Objects.equals(stop.get("waterType"),row.get("waterType"))
                    && Objects.equals(stop.getOrDefault("collectType",row.get("waterType")),row.get("waterType")),
                    "车次的到厂车辆、接收单位或类别不一致",409);
            require(day.compareTo(TODAY)<=0 && day.compareTo(text(stop.get("collectDay")))>=0,"请核对收运与接收日期");
            WaterPapers.revision(stop);
            // All stops refer to a single weigh-in. The amount does not describe an individual stop.
            stop.putAll(map("receiveId",number,"received",actual,"receiveDay",day,"receiveSource",source,"receiveBy",c.account,
                    "receivedAt",c.now,"receiveType",stop.get("waterType"),"status","已接收","billingAmount",stop.get("collected")));
            c.touch(KEY,stop);
            c.event(stop,"确认整车接收",number+" · "+measure(actual)+" 吨 · "+source);
        }
    }

    static void saveResult(Change c,Map<String,Object> row) {
        c.allow(CENTER);
        require("pickup".equals(row.get("kind")) && "已接收".equals(row.get("status"))
                && text(row.get("receipt")).isEmpty(),"仅可保存已接收且未出具回执的车次",409);
        String day=validDate(c.fields.get("disposeDay"));
        require(day.compareTo(text(row.get("receiveDay")))>=0 && day.compareTo(TODAY)<=0,"请核对处理日期");
        var amount=mass(c.fields.get("disposed"),"实际处理量");
        String discharge=input(c,"discharge","排放情况");
        String destination=input(c,"destinationAfter","处理去向");
        var trip=stops(c,row);
        for (var stop:trip) {
            stop.putIfAbsent("receiveId","JS-"+trip.getFirst().get("id"));
            stop.putAll(map("disposed",amount,"disposeDay",day,"disposedAt",c.now,
                    "discharge",discharge,"destinationAfter",destination));
            c.touch(KEY,stop);
            c.event(stop,"保存处理结果",stop.get("receiveId")+" · "+measure(amount)+" 吨 · "+destination);
        }
    }

    static void issueReceipt(Change c,Map<String,Object> row) {
        c.allow(CENTER);
        require("已接收".equals(row.get("status")) && row.get("disposed")!=null
                && text(row.get("receipt")).isEmpty(),"请先保存处理结果，每次接收只出具一份回执",409);
        String receipt="HZ-"+row.get("receiveId");
        BatchIndex.checkReceipt(c,receipt);
        row.put("receipt",receipt);
        c.upload(row);
        var proof=history(row,"files").getLast();
        for (var stop:stops(c,row)) {
            stop.put("receipt",receipt);
            stop.put("receiptAt",c.now);
            if (stop!=row) {
                var reference=new LinkedHashMap<>(proof);
                reference.put("task",stop.get("id"));
                history(stop,"files").add(reference);
            }
            c.touch(KEY,stop);
            c.event(stop,"出具处理回执",receipt+" · "+proof.get("name"));
        }
    }
}
