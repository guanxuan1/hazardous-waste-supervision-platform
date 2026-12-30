package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import static cn.waste.regulation.domain.Values.*;

/** Additional D-1 operations use the same transactional registry, evidence store and version checks. */
public final class D1Operations {
    private D1Operations() {}
    private static final Set<String> DEVICES=Set.of("液位计","流量计","视频监控","电子地磅","称重设备","定位设备","车载称重","地磅","摄像头","车载定位","GPS定位","GPS");
    public static boolean device(Map<String,Object> d) {
        return DEVICES.contains(text(d.get("type"))) && !text(d.get("name")).contains("水表");
    }
    private static final String GRID = "网格员";

    public static List<Map<String,Object>> officers(Registry state, Actor actor, boolean demo) {
        var result = new ArrayList<Map<String,Object>>();
        if (!AccessPolicy.isBranch(actor)) return result;
        if (demo && actor.dongguanReviewer()) {
            var grid = Actor.demoGrid();
            result.add(map("id",grid.id(),"name",grid.name(),"grid",grid.company(),"zone",grid.zone()));
        }
        for (var u : state.data().get("users")) {
            if (GRID.equals(u.get("role")) && "启用".equals(u.get("status")) && actor.covers(u.get("zone")))
                result.add(map("id",u.get("id"),"name",u.get("name"),"grid",u.get("company"),"zone",u.get("zone")));
        }
        return result;
    }

    private static String input(Change c,String key,String label) {
        String value=mandatory(c.fields.get(key),label);
        require(value.length()<=500,label+"不能超过 500 字");
        return value;
    }
    private static void regulator(Change c) {
        require(AccessPolicy.isBranch(c.actor) && Set.of("审批员","核查员").contains(c.role),"请由辖区监管员办理",403);
    }
    static boolean command(Change c,Map<String,Object> r) {
        if (!"dossiers".equals(c.key)) return false;
        switch(c.action) {
            case "gridAssign","gridReport","gridSubmit","gridReturn","gridDecide" -> grid(c,r);
            case "saveQuarter" -> material(c,r);
            case "readNotice" -> readNotice(c,r);
            case "batchReconcile" -> reconcile(c,r);
            default -> {return false;}
        }
        return true;
    }

    private static void grid(Change c,Map<String,Object> r) {
        boolean report="gridReport".equals(c.action), submit="gridSubmit".equals(c.action);
        if (report || submit) require(GRID.equals(c.role),"请由网格员办理",403);
        else regulator(c);
        if (report || "gridAssign".equals(c.action)) {
            require(r==null,"不能覆盖已有巡查",409);
            var staff = report ? map("id",c.actor.id(),"name",c.actor.name(),"grid",c.actor.company(),"zone",c.actor.zone())
                    : officers(c.snapshot(),c.actor,c.actor.dongguanReviewer()).stream()
                    .filter(u -> u.get("id").equals(c.fields.get("assigneeId"))).findFirst()
                    .orElseThrow(() -> new RuleViolation(403,"网格员不在本辖区"));
            String task=report ? "主动上报" : input(c,"task","协查事项");
            String source=text(c.fields.get("caseId"));
            if (!report && !source.isEmpty()) {
                var alert=c.get("alerts",source);
                require(c.actor.covers(alert.get("zone")) && !"已办结".equals(alert.get("status"))
                        && !"产业中心".equals(alert.get("handling")),"未获授权的协查工单",403);
                require(c.rows("dossiers").stream().noneMatch(t -> source.equals(t.get("caseId"))
                        && staff.get("id").equals(t.get("assigneeId")) && !"已研判".equals(t.get("status"))),
                        "已有协查任务，请在原编号下退回补充",409);
            }
            r=c.add("dossiers",map("kind","gridTask","name",task,"mode",report?"主动上报":"协查",
                    "grid",staff.get("grid"),"assigneeId",staff.get("id"),"assignee",staff.get("name"),
                    "location",input(c,"location","地点"),"zone",staff.get("zone"),"task",task,"caseId",report?"":source,
                    "status","待执行","events",new ArrayList<>(),"files",new ArrayList<>()));
            if (!report) {c.event(r,"派发协查",task);return;}
        }
        require(r!=null && "gridTask".equals(r.get("kind")),"未找到巡查记录",409);
        if (report || submit) {
            require(c.actor.id().equals(r.get("assigneeId")) && c.actor.company().equals(r.get("grid"))
                    && c.actor.covers(r.get("zone")),"只可回传本人网格任务",403);
            require(Set.of("待执行","待补充").contains(r.get("status")),"请勿重复回传",409);
            String day=validDate(c.fields.get("day")), time=input(c,"time","巡查时间");
            require(day.compareTo(TODAY)<=0 && time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]"),"请核对巡查时间");
            String facts=input(c,"facts","现场事实");
            if (c.fields.containsKey("dataURL")) {
                require(text(c.fields.get("dataURL")).startsWith("data:image/"),"请上传现场原图");
                c.upload(r,"巡查原图");
            }
            var files=history(r,"files");
            require(!files.isEmpty(),"请上传现场原图");
            var submissions=history(r,"gridVersions");
            submissions.add(map("at",c.now,"occurredAt",day+" "+time,"facts",facts,
                    "fileId",files.getLast().get("id"),"correction",text(r.get("correction"))));
            r.putIfAbsent("firstReportDay",TODAY);
            r.putAll(map("facts",facts,"occurredAt",day+" "+time,"status","待研判","submissionsCount",submissions.size()));
            c.event(r,report?"主动上报":submissions.size()>1?"原号补充":"协查回传",facts);
            if (!text(r.get("caseId")).isEmpty()) {
                var alert=c.get("alerts",text(r.get("caseId")));
                c.touch("alerts",alert);
                c.event(alert,"协查证据回传",r.get("id")+" · "+r.get("location"));
                var links=history(alert,"gridEvidence");
                links.add(map("id",r.get("id"),"version",submissions.size(),"time",c.now));
            }
            return;
        }
        require("待研判".equals(r.get("status")),"仅可研判已回传任务",409);
        String note=mandatory(c.note,"研判意见或缺项");
        if ("gridReturn".equals(c.action)) {
            r.put("status","待补充");
            r.put("correction",note);
            c.event(r,"退回补充",note);
            return;
        }
        String company=text(c.fields.get("company"));
        if (!company.isEmpty()) {
            var org=c.get("companies",company,"name");
            require(c.actor.covers(org.get("zone")),"不属于本人辖区",403);
            r.put("company",company);
        }
        String result=input(c,"decision","研判结果");
        require(Set.of("研判留存","转核查工单").contains(result),"请选择研判结果");
        if ("转核查工单".equals(result)) {
            require(text(r.get("caseId")).isEmpty(),"该协查已关联工单",409);
            require(!company.isBlank(),"转工单前请先核实企业");
            var alert=AlertWorkflow.alert(c,r,"网格巡查",note,"中风险","",text(r.get("id")),"",false);
            r.put("caseId",alert.get("id"));
        }
        r.putAll(map("status","已研判","conclusion",note));
        c.event(r,result,note);
    }

    private static void material(Change c,Map<String,Object> r) {
        regulator(c);
        var company=c.get("companies",input(c,"company","产废企业"),"name");
        require("产废企业".equals(company.get("type")) && c.actor.covers(company.get("zone")),"只可核算辖区产废企业",403);
        String key=input(c,"lineNo","台账明细编号");
        String day=validDate(c.fields.get("day"));
        require(day.compareTo(TODAY)<=0,"消耗日期不能晚于业务日");
        LocalDate date=LocalDate.parse(day);
        String quarter=date.getYear()+"年第"+((date.getMonthValue()-1)/3+1)+"季度";
        if(r==null) {
            require(c.rows("dossiers").stream().noneMatch(d -> "quarterMaterial".equals(d.get("kind"))
                    && company.get("id").equals(d.get("companyId")) && key.equalsIgnoreCase(text(d.get("lineNo")))),
                    "该企业的台账明细已登记，请按原编号补充或重算",409);
            r=c.add("dossiers",map("kind","quarterMaterial","name",key,"lineNo",key,"company",company.get("name"),
                    "companyId",company.get("id"),"zone",company.get("zone"),"events",new ArrayList<>()));
        } else {
            require("quarterMaterial".equals(r.get("kind")) && company.get("id").equals(r.get("companyId"))
                    && key.equals(r.get("lineNo")) && quarter.equals(r.get("quarter")),"请沿用原台账编号、企业和季度",409);
            var prior=new LinkedHashMap<>(r);
            prior.keySet().removeAll(Set.of("events","versions"));
            history(r,"versions").add(prior);
        }
        r.putAll(map("day",day,"quarter",quarter,"process",input(c,"process","工艺"),
                "waterType",input(c,"waterType","废水类别"),"material",input(c,"material","物料")));
        r.keySet().removeAll(Set.of("usageKg","lower","upper","validFrom","validTo","minT","maxT","basis"));
        for(String field: List.of("usageKg","lower","upper")) {
            if(!text(c.fields.get(field)).isEmpty()) r.put(field,quantity(c.fields.get(field),"耗量或系数",0,100000000));
        }
        for(String field: List.of("validFrom","validTo"))
            if(!text(c.fields.get(field)).isEmpty()) r.put(field,validDate(c.fields.get(field)));
        String basis=text(c.fields.get("basis"));
        r.put("basis",basis);
        if(r.containsKey("lower") && r.containsKey("upper")) require(decimal(r.get("lower")).compareTo(decimal(r.get("upper")))<=0,"系数下限不可超过上限");
        if(!r.keySet().containsAll(List.of("lower","upper","usageKg","validFrom","validTo")) || basis.isBlank())
            r.put("status","待补资料");
        else if(day.compareTo(text(r.get("validFrom")))<0 || day.compareTo(text(r.get("validTo")))>0)
            r.put("status","系数不适用");
        else {
            BigDecimal amount=decimal(r.get("usageKg")).movePointLeft(3);
            r.putAll(map("minT",amount.multiply(decimal(r.get("lower"))),"maxT",amount.multiply(decimal(r.get("upper"))),"status","已核算"));
        }
        c.event(r,"季度物料核算",quarter+" · "+key+" · "+r.get("status"));
    }

    private static void readNotice(Change c,Map<String,Object> r) {
        require(r!=null && WaterRecords.application(text(r.get("kind"))) && r.get("events") instanceof List<?>,
                "请选择有效的业务消息",409);
        int count=history(r,"events").size();
        require(count>0 && Integer.toString(count).equals(text(c.fields.get("count"))),"消息有更新，请刷新",409);
        var mark=c.rows("messages").stream().filter(m -> "d1Read".equals(m.get("kind")) && c.actor.id().equals(m.get("ownerId"))
                && c.id.equals(m.get("source"))).findFirst().orElseGet(() -> c.add("messages",map("name","消息已读","kind","d1Read",
                    "ownerId",c.actor.id(),"source",c.id,"zone",r.get("zone"))));
        mark.put("readCount",count);
        mark.put("readAt",c.now);
        c.touch("messages",mark);
    }

    private static void reconcile(Change c,Map<String,Object> origin) {
        require("处置员".equals(c.role) && origin==null,"仅处置企业可按联单发起",403);
        require(c.fields.get("items") instanceof List<?>,"请选择联单");
        var items=(List<?>)c.fields.get("items");
        require(!items.isEmpty() && items.size()<=300,"一次请选择 1 至 300 张联单");
        var ids=new HashSet<String>();
        int count=0;
        for(var item : items) {
            require(item instanceof Map<?,?>,"请核对联单数据");
            var request=(Map<?,?>)item;
            String id=mandatory(request.get("id"),"联单号");
            require(ids.add(id),"同一张联单不可重复选择",409);
            var row=c.get("dossiers",id);
            require("pickup".equals(row.get("kind")) && c.actor.company().equals(row.get("destination"))
                    && (row.get("destinationId")==null || c.actor.companyId().equals(row.get("destinationId"))),"不可发起其他单位对账",403);
            if(!Set.of("","待更正").contains(text(row.get("billing"))) || text(row.get("receipt")).isEmpty()
                    || !Objects.equals(row.get("receipt"),request.get("receipt"))
                    || row.get("collected")==null || decimal(row.get("collected")).compareTo(decimal(request.get("collected")))!=0
                    || !Integer.toString(history(row,"billHistory").size()).equals(text(request.get("cycle")))
                    || !Boolean.TRUE.equals(Clearance.describe(c.snapshot(),row).get("closed"))) continue;
            row.put("billing","待企业确认");
            row.put("billingAmount",row.get("collected"));
            row.put("billingId","DZ-"+id+"-"+(history(row,"billHistory").size()+1));
            history(row,"billHistory").add(map("state","待企业确认","time",c.now,"account",c.account,
                    "receipt",row.get("receipt"),"amount",row.get("collected"),"billingId",row.get("billingId"),"note","批量发起"));
            c.touch("dossiers",row);
            c.event(row,"发起对账",row.get("billingId")+" · "+row.get("collected")+" 吨");
            count++;
        }
        require(count>0,"所选联单状态已变化或存在异议、缺证，没有可发起对账的记录",409);
    }
}
