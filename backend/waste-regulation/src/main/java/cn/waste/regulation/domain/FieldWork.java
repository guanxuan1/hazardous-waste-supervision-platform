package cn.waste.regulation.domain;

import java.time.LocalDate;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

/** Immutable point-in-time decisions and driver feedback on the existing waybill. */
final class FieldWork {
    static void plan(Change c, Map<String,Object> r, String kind) {
        var site = c.get("sites",input(c,"source","产废点"));
        r.putAll(map("source",site.get("id"),"site",site.get("name"),"company",site.get("company"),
                "zone",site.get("zone"),"storage",site.get("storage"),"code",site.get("code"),
                "capacity",site.get("capacity"),"recorded",c.now,"operator",c.account));
        var projects = c.rows(KEY).stream().filter(p -> "project".equals(p.get("kind"))
                && site.get("id").equals(p.get("source"))).toList();
        if (kind.equals("project")) {
            copy(c,r,"experiment","实验类型","pipeline","收集管路","packaging","包装方式","commissioned","投用情况",
                    "rhythm","初始收集节奏","manager","项目负责人");
            r.put("revision",projects.size()+1);
            r.put("status","已建档");
            return;
        }
        String decision = input(c,"decision","采纳决定");
        require(Set.of("采纳","调整","不采纳").contains(decision),"请选择采纳决定");
        if (!"采纳".equals(decision)) mandatory(c.note,"处理理由");
        copy(c,r,"basis","计算依据","recommendation","建议频次","sampleIds","样本说明");
        if (!decision.equals("不采纳")) {
            String rhythm = decision.equals("采纳") ? text(r.get("recommendation")) : input(c,"rhythm","调整后频次");
            require(!"待核对".equals(rhythm),"缺少依据，请调整后制定计划");
            r.put("rhythm", rhythm);
        }
        if(!text(c.fields.get("week")).isEmpty()) r.put("week",quantity(c.fields.get("week"),"预测量",0,100000000));
        r.put("pending",quantity(c.fields.get("pending"),"待安排量",0,100000000));
        r.put("project",projects.isEmpty()?"未建档":projects.getFirst().get("id"));
        r.put("period",LocalDate.parse(TODAY).plusDays(1).toString());
        r.put("decision",decision);
        r.put("status",decision.equals("不采纳")?decision:"已排计划");
    }

    static void driver(Change c, Map<String,Object> batch) {
        c.allow("驾驶员");
        require(batch!=null && Set.of("已派车","在途").contains(batch.get("status")),"仅可反馈当前收运任务");
        String action=input(c,"node","司机节点");
        if (action.equals("异常")) {
            mandatory(c.note,"异常原因");
            AlertWorkflow.alert(c,batch,"司机上报异常",batch.get("plate")+" · "+c.note,"中风险",c.id,c.id,"",true);
        } else {
            String last=text(batch.get("driverNode"));
            boolean transit="在途".equals(batch.get("status"));
            boolean valid = switch(action) {
                case "接单" -> last.isEmpty() && !transit;
                case "到达" -> last.equals("接单") && !transit;
                case "离开" -> !last.equals("离开") && transit;
                default -> false;
            };
            require(valid,"请按接单、到达、现场交接、离开的顺序记录节点");
            batch.put("driverNode",action);
        }
        c.event(batch,"司机"+action,batch.get("plate")+" · "+batch.get("driver")+" "+c.note);
    }
}
