package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** An active contract/year/category may belong to only one pending or approved plan. */
final class WaterPlans {
    private WaterPlans() {}

    static void read(Change c, Map<String,Object> row) {
        row.remove("planLines");
        if (!c.fields.containsKey("planLines")) return;
        require(c.fields.get("planLines") instanceof List<?>,"年度计划明细格式错误");
        var input=(List<?>)c.fields.get("planLines");
        require(!input.isEmpty() && input.size()<=200,"请提供 1 至 200 行计划明细");
        var lines=new ArrayList<Map<String,Object>>();
        for (var item:input) {
            require(item instanceof Map<?,?>,"请核对计划明细");
            var line=(Map<?,?>)item;
            lines.add(map("waterType",mandatory(line.get("waterType"),"合同废水类别"),
                    "amount",optional(line.get("amount"))));
        }
        row.put("planLines",lines);
    }

    private static BigDecimal optional(Object v) {
        return text(v).isEmpty()?null:mass(v,"计划水量");
    }

    private static List<Map<String,Object>> entries(Map<String,Object> record, String field) {
        return record.get(field) instanceof List<?> list && !list.isEmpty()?history(record,field):List.of(record);
    }

    private static Map<String,Object> resolve(List<Map<String,Object>> items,String type,String label) {
        if (type.isEmpty() && items.size()==1) return items.getFirst();
        return items.stream().filter(r -> !type.isEmpty() && type.equals(r.get("waterType"))).findFirst()
                .orElseThrow(()->new RuleViolation(400,"请从"+label+"中选择废水类别"));
    }

    private static BigDecimal sum(List<Map<String,Object>> lines,String key) {
        if (lines.stream().anyMatch(r->r.get(key)==null)) return null;
        return lines.stream().map(r->decimal(r.get(key))).reduce(BigDecimal.ZERO,BigDecimal::add);
    }

    private static Boolean over(Object amount,Object limit) {
        return amount==null || limit==null?null:decimal(amount).compareTo(decimal(limit))>0;
    }

    static void annual(Change c,Map<String,Object> row,Map<String,Object> agreement,boolean complete) {
        var signed=entries(agreement,"items");
        var types=new LinkedHashSet<String>();
        var checked=new ArrayList<Map<String,Object>>();
        for (var line:entries(row,"planLines")) {
            var item=resolve(signed,text(line.get("waterType")),"有效合同");
            String type=mandatory(item.get("waterType"),"合同废水类别");
            require(types.add(type),"请合并同一类别的年度计划："+type);
            var limit=item.get("limit");
            if (limit==null && signed.getFirst()==agreement) {
                var profile=WaterForms.approved(c,row);
                if (profile!=null) {
                    for (var water:entries(profile,"waterTypes"))
                        if (type.equals(water.get("waterType"))) limit=water.get("limit");
                    row.put("profileId",profile.get("id"));
                    row.put("profileVersion",profile.getOrDefault("profileVersion",1));
                }
            }
            var amount=line.get("amount");
            if (complete) mass(amount,"计划转移量");
            checked.add(map("waterType",type,"amount",amount,"limit",limit,"contractAmount",item.get("contractAmount"),
                    "overLimit",over(amount,limit),"overContract",over(amount,item.get("contractAmount"))));
        }
        if (complete) {
            for (var other : c.rows(Dossiers.KEY)) {
                if (!"annual".equals(other.get("kind")) || Objects.equals(row.get("id"), other.get("id"))
                        || !Objects.equals(row.get("parent"), other.get("parent"))
                        || !Objects.equals(row.get("year"), other.get("year"))
                        || !Set.of("审核中","通过审核").contains(other.get("status"))) continue;
                for (var line : entries(other,"planLines")) {
                    String type = text(line.get("waterType"));
                    require(!types.contains(type),"该合同本年度已申报"+type+"，请核对原计划 "+other.get("id"),409);
                }
            }
        }
        row.put("planLines",checked);
        row.put("waterType",String.join("、",types));
        for (String key:List.of("amount","limit","contractAmount")) row.put(key,sum(checked,key));
        row.put("exceeds",checked.stream().anyMatch(l->Boolean.TRUE.equals(l.get("overLimit"))));
        row.put("overContract",checked.stream().anyMatch(l->Boolean.TRUE.equals(l.get("overContract"))));
        if (!complete || !(Boolean.TRUE.equals(row.get("exceeds")) || Boolean.TRUE.equals(row.get("overContract")))) return;
        mandatory(row.get("explanation"),"计划超量说明");
        var proof=history(row,"files").stream().filter(file -> !file.containsKey("supersededBy")
                && "超量证明".equals(file.get("purpose"))).toList();
        require(!proof.isEmpty(),"计划量超过签订量或批复量，请上传本次年度计划的超量证明");
        if ("approve".equals(c.action)) {
            require(proof.stream().anyMatch(file -> !Set.of("待核验","需补传").contains(text(file.get("verification")))),
                    "请先核实本次超量证明",409);
            row.put("excessReview",map("opinion",mandatory(c.note,"核对超量说明与证明后的审批意见"),
                    "reviewer",c.actor.name(),"time",c.now,
                    "proofs",proof.stream().map(file -> file.get("id")).toList()));
        }
    }

    static List<String> pendingPickups(List<Map<String,Object>> records, Object agreement) {
        var plans=new HashSet<>();
        for (var item:records) if ("annual".equals(item.get("kind")) && Objects.equals(agreement,item.get("parent")))
            plans.add(item.get("id"));
        var pending=new ArrayList<String>();
        for (var item:records) {
            if (!"pickup".equals(item.get("kind")) || !(plans.contains(item.get("parent"))
                    || Objects.equals(agreement,item.get("agreementId")))) continue;
            var status=RegulationPolicy.HOLD.equals(item.get("status"))?item.get("resumeStatus"):item.get("status");
            if (Set.of("处理中心确认","待确认时段","待调度","待转移","转移中").contains(text(status)))
                pending.add(text(item.get("id")));
        }
        return pending;
    }

    static void pickup(Map<String,Object> row,Map<String,Object> plan,Map<String,Object> agreement) {
        var line=resolve(entries(plan,"planLines"),text(row.get("waterType")),"已批年度计划");
        String type=mandatory(line.get("waterType"),"计划废水类别");
        var item=resolve(entries(agreement,"items"),type,"关联合同");
        row.putAll(map("waterType",type,"planAmount",line.get("amount"),"limit",line.get("limit"),
                "contractAmount",item.get("contractAmount"),"planLineId",plan.get("id")+"/"+type));
    }

    // The live ledger is authoritative. Count each application only once, including pending time changes.
    static void requireAvailable(Change c, Map<String,Object> row) {
        requireAvailable(c,row,mass(row.get("amount"),"申请量"));
    }

    static void requireAvailable(Change c,Map<String,Object> row,BigDecimal requested) {
        var available=mass(row.get("planAmount"),"年度计划明细水量");
        for (var other : c.rows(Dossiers.KEY)) {
            if (!"pickup".equals(other.get("kind")) || Objects.equals(row.get("id"),other.get("id"))
                    || !Objects.equals(row.get("parent"),other.get("parent"))
                    || !Objects.equals(row.get("waterType"),other.get("waterType"))) continue;
            String status=text(other.get("status"));
            if (RegulationPolicy.HOLD.equals(status)) status=text(other.get("resumeStatus"));
            if (Set.of("转移中","已接收").contains(status)) {
                available=available.subtract(mass(other.get("collected"),"已收运实测量"));
            } else if (Set.of("处理中心确认","待确认时段","待调度","待转移").contains(status)) {
                var reserved=mass(other.get("amount"),"在办申请量");
                if (WaterMetering.net(other) && other.get("verifiedAmount")!=null)
                    reserved=reserved.max(mass(other.get("verifiedAmount"),"本站净重"));
                available=available.subtract(reserved);
            }
        }
        require(requested.compareTo(available)<=0,
                ("verifyPickup".equals(c.action) || "collect".equals(c.action)?"本站净重":"申请量")
                        +"超过该类别年度计划可用量 "+measure(available.max(BigDecimal.ZERO))+" 吨，请核对已收运量与在办预占",409);
    }
}
