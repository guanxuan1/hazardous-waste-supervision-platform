package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Operation;
import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** A single pre-admitted pickup for the bundled D-1 crew. Never exposed as an HTTP action. */
public final class DriverSample {
    private DriverSample() {}

    public static Change assign(Registry state, Map<String,Integer> counters, Actor dispatcher, Actor driver) {
        require("demo03".equals(dispatcher.account()) && "调度员".equals(dispatcher.role())
                && "demo04".equals(driver.account()) && "王磊".equals(driver.name())
                && "驾驶员".equals(driver.role()),"仅限默认收运岗位",403);
        String plate = "粤S·T0001", type = "清洗废水", slot = "11:00–12:00";
        var request = new Operation(state.version(),null,null,"dispatchPickup","dossiers","",
                map("plate",plate,"driver",driver.name()));
        var c = new Change(state,counters,request,dispatcher,null);
        var plan = c.get("dossiers","YW-2612-003");
        String company = "东莞穗澜新材料（模拟）";
        require(company.equals(plan.get("company")) && driver.company().equals(plan.get("destination"))
                && "YW-2612-002".equals(plan.get("parent")),"默认计划或合同已变更",409);
        var producer = WaterRecords.company(c,company,"产废企业");
        String zone = text(producer.get("zone"));
        String water = RegulationPolicy.WATER;
        var row = c.add("dossiers",map("kind","pickup","name","收水联单","status","待调度",
                "workflowVersion",2,"company",company,"companyId",producer.get("id"),"zone",zone,
                "parent",plan.get("id"),"waterType",type,"amount",2,"day",TODAY,"slot",slot,
                "objectClass",water,"policy",RegulationPolicy.resolve(state,water,water,zone),
                "determinationBasis","本机样本 · 清洗废水","determinedAt",c.now,
                "permitCheck",map("destination",driver.company(),"scope",type,"expiry","2027-12-31",
                        "basis","本机样本 · 接收资质","time",c.now),
                "events",new ArrayList<>(),"files",new ArrayList<>()));
        WaterRecords.link(c,row,"pickup",true);
        WaterPlans.requireAvailable(c,row);
        WaterInbox.submitted(c,row,"处理中心确认");
        row.putAll(map("workDay",TODAY,"workSlot",slot,"admittedAt",c.now,"manifestNo",row.get("id")));
        WaterRecords.checkDate(c,row);
        WaterPapers.issue(c,row,"pickup");
        WaterTrips.assign(c,row);
        row.put("status","待转移");
        c.event(row,"确认派车",plate+" · "+driver.name()+" · "+slot,"系统");
        return c;
    }
}
