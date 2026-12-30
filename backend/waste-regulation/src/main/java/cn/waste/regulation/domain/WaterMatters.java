package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

/** Separate the legal entity, individual contracts, and supplementary reports. */
final class WaterMatters {
    private WaterMatters() {}

    static void owner(Change c) {
        require(ADMIN.equals(c.role) || ENTERPRISE.equals(c.role) && "company".equals(c.actor.type()),
                "企业注销仅限企业主发起",403);
    }

    static void check(Change c, Map<String,Object> row, String kind) {
        mandatory(row.get("note"),"事由");
        if ("supplement".equals(kind)) {
            mandatory(row.get("subject"),"事项名称");
            require(validDate(row.get("occurredDay")).compareTo(TODAY)<=0,"发生时间不能晚于业务日");
            mandatory(row.get("measures"),"已采取措施");
            related(c,row);
        } else {
            require(c.rows(KEY).stream().noneMatch(d -> "closure".equals(d.get("kind"))
                    && !Objects.equals(d.get("id"),row.get("id")) && Objects.equals(d.get("companyId"),row.get("companyId"))
                    && "审核中".equals(d.get("status"))),"该企业已有注销申请在审核",409);
            if ("approve".equals(c.action)) close(c,row);
        }
    }

    static Map<String,Object> related(Change c,Map<String,Object> row) {
        String id=text(row.get("linkedPickup"));
        if (id.isEmpty()) return null;
        var pickup=c.get(KEY,id);
        require("pickup".equals(pickup.get("kind")) && row.get("company").equals(pickup.get("company"))
                && (pickup.get("companyId")==null || row.get("companyId").equals(pickup.get("companyId")))
                && !"草稿".equals(pickup.get("status")),"请关联本企业已提交的拉水申请",403);
        return pickup;
    }

    private static void close(Change c,Map<String,Object> row) {
        String name=text(row.get("company"));
        mandatory(c.note,"属地核定依据");
        for (var d:c.rows(KEY)) {
            if (!name.equals(d.get("company")) || row.get("id").equals(d.get("id"))) continue;
            String status=text(d.get("status"));
            boolean unbilled="pickup".equals(d.get("kind")) && "已接收".equals(status) && !"已确认".equals(d.get("billing"));
            boolean processing=Set.of("审核中","处理中心确认","注销待确认","待转移","转移中",RegulationPolicy.HOLD).contains(status)
                    || "草稿".equals(status) && d.containsKey("requestedAt");
            boolean contract="合同有效".equals(status) && text(d.get("expiry")).compareTo(TODAY)>=0;
            require(!unbilled && !processing && !contract,"请先办结相关业务或注销有效合同："+d.get("id"),409);
        }
        for (var batch:c.rows("batches")) if (name.equals(batch.get("company")))
            require("已确认".equals(batch.get("billing")) || Set.of("已撤销","已作废").contains(batch.get("status")),
                    "请先办结批次："+batch.get("id"),409);
        require(c.rows("alerts").stream().noneMatch(a->name.equals(a.get("company"))
                        && !Clearance.obsoleteWeighingSample(a) && !"已办结".equals(a.get("status"))),
                "请先完成本单位的异常复核",409);
        var org=WaterRecords.company(c,name,"产废企业");
        org.put("status","注销");
        org.put("closedByRequest",row.get("id"));
        c.touch("companies",org);
        c.event(org,"属地核定企业注销",c.note);
    }

    // Limits entered with a report are comparison values, not a legal classification.
    static void inspect(Change c,Map<String,Object> row) {
        var linked=related(c,row);
        var hits=new ArrayList<String>();
        for (var item:history(row,"indicators")) {
            if (item.get("reading")==null || item.get("limit")==null) continue;
            if (decimal(item.get("reading")).compareTo(decimal(item.get("limit")))>0)
                hits.add(item.get("indicator")+" "+item.get("reading")+" > "+item.get("limit")+" "+item.get("unit"));
        }
        row.put("reviewFlags",String.join("、",hits));
        if (!hits.isEmpty()) {
            String source=linked==null?text(row.get("id")):text(linked.get("id"));
            var alert=AlertWorkflow.alert(c,row,"检测指标待核查","检测报告 "+row.get("id")+" · "+row.get("reviewFlags")
                    +"（人工对照值，需复核物料属性）","中风险","",source,"",true);
            row.put("reviewAlert",alert.get("id"));
        }
    }
}
