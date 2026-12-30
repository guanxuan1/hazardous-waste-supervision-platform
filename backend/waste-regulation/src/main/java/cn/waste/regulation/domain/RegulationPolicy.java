package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** §2.3.1. Source and applicable route are separate. Never decide hazard status from a name or a code. */
public final class RegulationPolicy {
    static final String LAB = "实验室废液", HAZARD = "液态危险废物", WATER = "零散工业废水", OUT = "排入水体废水";
    static final String HOLD = "待定性暂存/核查";
    static final List<String> TYPES = List.of(WATER, HAZARD, LAB, OUT);
    static final Set<String> REASONS = Set.of("属性不清", "存在争议", "需要鉴别", "申请核定");
    private static final String POLICY = "监管对象规则";
    private static final List<String> FIELDS = List.of("template","transport","manifestRule","receiver","retention","grading");
    private static final List<String> LABELS = List.of("申报模板","运输要求","联单规则","处置单位资质","留存期限及依据","异常分级");

    private RegulationPolicy() {}

    private static Map<String,Object> baseline(String type, String route) {
        boolean direct = OUT.equals(route), water = WATER.equals(route);
        String transport = direct ? "不适用" : water ? "合同、计划、承运人与运输证" : "车辆品类、人员资质、核载及时窗";
        String manifest = direct ? "不适用" : water ? "收水联单、收运及接收确认" : "转移联单、当前回执三方确认";
        return map("objectClass",type, "route",route, "zone","通用", "version","演示-1",
                "template", (LAB.equals(type) ? "实验室来源 / " : "") + (direct ? "处理排放" : water ? "收水联单" : "产废申报"),
                "transport",transport,"manifestRule",manifest,
                "receiver",direct ? "排放许可及排口" : water ? "废水处理范围核验" : "对应代码及许可范围核验",
                "retention","待核定，不自动删除","grading", direct ? "排放异常复核" : "计量差异复核",
                "level","中风险","hours",24,"basis","演示配置，24 小时仅供试算","effective",TODAY);
    }

    public static List<Map<String,Object>> catalog(Registry registry) {
        var rows = new ArrayList<Map<String,Object>>();
        for (String type : TYPES) {
            if (LAB.equals(type)) {
                rows.add(baseline(type,HAZARD));
                rows.add(baseline(type,WATER));
            } else rows.add(baseline(type,type));
        }
        for (var rule : registry.data().get("rules")) {
            if (rule.get("policy") instanceof Map<?,?> m) rows.add(mapFrom(m));
        }
        return rows;
    }

    static Map<String,Object> mapFrom(Map<?,?> input) {
        var copy = new LinkedHashMap<String,Object>();
        input.forEach((key,value) -> copy.put(key.toString(), value));
        return copy;
    }

    private static Map<String,Object> resolve(Registry registry, String type, String route, String zone) {
        var matches = catalog(registry).stream()
                .filter(r -> type.equals(r.get("objectClass")) && route.equals(r.get("route")))
                .filter(r -> "通用".equals(r.get("zone")) || zone.equals(r.get("zone")))
                .filter(r -> TODAY.compareTo(text(r.get("effective"))) >= 0)
                .sorted(Comparator.<Map<String,Object>>comparingInt(r -> zone.equals(r.get("zone")) ? 1 : 0)
                        .thenComparing(r -> text(r.get("effective")))
                        .thenComparingLong(r -> r.get("revision") == null ? 0L : decimal(r.get("revision")).longValue()).reversed()).toList();
        require(!matches.isEmpty(), "该来源与办理路径不匹配，请保留核查并选择正确的申报入口",409);
        return matches.getFirst();
    }

    static void publish(Change c) {
        c.allow("运维员");
        require(c.id.isEmpty(),"规则须按新版本发布");
        var f = c.fields;
        var type = mandatory(f.get("objectClass"),"监管对象");
        var route = mandatory(f.get("route"),"适用路径");
        var zone = mandatory(f.get("zone"),"辖区");
        require(c.rows("companies").stream().anyMatch(r -> zone.equals(r.get("zone"))),"请选择已有辖区");
        var p = new LinkedHashMap<>(resolve(c.snapshot(),type,route,zone));
        for (int i=0;i<FIELDS.size();i++) p.put(FIELDS.get(i), mandatory(f.get(FIELDS.get(i)),LABELS.get(i)));
        String level = text(f.get("level"));
        require(Set.of("低风险","中风险","高风险").contains(level),"请选择计量差异等级");
        var hours = quantity(f.get("hours"),"凭证回传时限（小时）",1,8760);
        require(hours.stripTrailingZeros().scale() <= 0,"时限须为整数小时");
        String version = "R" + (c.snapshot().version()+1);
        p.putAll(map("zone",zone,"effective",TODAY,"hours",hours.intValue(),"basis",mandatory(c.note,"规则依据"),
                "level",level,"version",version,"revision",c.snapshot().version()+1,"publishedAt",c.now));
        var rule = c.add("rules",map("type",POLICY,"name",zone+" · "+type+" / "+route+" "+version,
                "policy",p,"zone",zone,"unit","小时","value",hours,"version",version,"status","启用"));
        c.event(rule,"发布分类矩阵",rule.get("name")+" · "+c.note);
    }

    static void declare(Change c, Map<String,Object> row, String fallback) {
        String type = text(c.fields.get("objectClass"));
        if (type.isEmpty()) type = fallback;
        require(type.isEmpty() || TYPES.contains(type),"请选择监管对象分类");
        boolean water = "pickup".equals(row.get("kind"));
        if (!type.isEmpty()) require(LAB.equals(type) || (water ? WATER : HAZARD).equals(type),
                "直接排放请用处理排放，零散工业废水请用收水联单，危废请用产废申报");
        String reason = text(c.fields.get("certainty"));
        if (reason.isEmpty()) reason = "属性不清";
        require(REASONS.contains(reason),"请选择属性情况");
        row.remove("determinationBasis");
        row.remove("determinedBy");
        row.remove("determinedAt");
        row.remove("policy");
        row.remove("permitCheck");
        row.putAll(map("objectClass",type,"certainty",reason,"declarationBasis",text(c.fields.get("declarationBasis")),
                "resumeStatus",row.get("status"),"status",HOLD));
    }

    static void outlet(Change c, Map<String,Object> row) {
        row.put("objectClass",OUT);
        row.put("policy",resolve(c.snapshot(),OUT,OUT,text(row.get("zone"))));
        row.put("permit",mandatory(c.fields.get("permit"),"排放许可或登记依据"));
    }

    static boolean determined(Map<String,Object> row) {
        return row.get("policy") instanceof Map<?,?> && !HOLD.equals(row.get("status"));
    }

    static String grade(Map<String,Object> row) {
        return row.get("policy") instanceof Map<?,?> p ? text(p.get("level")) : "中风险";
    }

    static void dispute(Change c, Map<String,Object> row) {
        c.allow("企业经办人","审批员","核查员");
        require(determined(row),"当前已在核查中",409);
        var reason=mandatory(c.note,"争议或重新鉴别依据");
        history(row,"priorPolicies").add(map("policy",row.get("policy"),"basis",row.get("determinationBasis"),
                "time",row.get("determinedAt"),"reviewer",row.get("determinedBy"),"dispute",reason));
        row.remove("policy");
        row.remove("permitCheck");
        row.remove("determinationBasis");
        row.put("certainty","存在争议");
        row.put("declarationBasis",reason);
        // Keep active trip occupancy and actual handling facts intact.
        if (Set.of("待审批","已批准","待派车","草稿","处理中心确认").contains(row.get("status"))) {
            row.put("resumeStatus",row.get("status"));
            row.put("status",HOLD);
        }
        c.event(row,"转待定性暂存/核查",reason);
    }

    static void classify(Change c, Map<String,Object> row) {
        c.allow("审批员");
        require(!determined(row),"已完成定性，不能覆盖原判定",409);
        boolean water = "pickup".equals(row.get("kind"));
        String type = mandatory(c.fields.get("objectClass"),"监管对象分类");
        String route = water ? WATER : HAZARD;
        require(route.equals(c.fields.get("route")),"判定去向与当前单据不符，请保留核查并按正确入口申报",409);
        String declared = text(row.get("objectClass"));
        require(!LAB.equals(declared) || LAB.equals(type),"请保留实验室来源");
        var policy = resolve(c.snapshot(),type,route,text(row.get("zone")));
        String basis = mandatory(c.note,"属性判定依据");
        String status = HOLD.equals(row.get("status")) ? text(row.get("resumeStatus")) : text(row.get("status"));
        row.putAll(map("objectClass",type,"policy",policy,"status",status,"determinedAt",c.now,
                "determinedBy",c.account,"determinationBasis",basis,"certainty","已判定"));
        c.event(row,"属性判定",type+" → "+route+" · "+policy.get("version")+" · "+basis);
    }

    static String scope(Map<String,Object> row) {
        return text("pickup".equals(row.get("kind")) ? row.get("waterType") : row.get("code"));
    }

    static void verify(Change c, Map<String,Object> row) {
        c.allow("审批员");
        require(determined(row),"请先完成属性判定",409);
        String target = mandatory(row.get("destination"),"接收单位");
        var org = c.get("companies",target,"name");
        require("处置单位".equals(org.get("type")) && "正常".equals(org.get("status")),"接收单位当前不可用");
        String expiry = validDate(c.fields.get("expiry"));
        String scope = mandatory(c.fields.get("scope"),"核准品类或代码");
        require(scope.equals(scope(row)) && target.equals(c.fields.get("destination")),"资质与当前品类或接收单位不匹配",409);
        String day = serviceDay(row);
        if ("pickup".equals(row.get("kind"))) {
            if (!text(row.get("workDay")).isEmpty()) day=validDate(row.get("workDay"));
            if ("处理中心确认".equals(row.get("status")) && !text(c.fields.get("workDay")).isEmpty())
                day=validDate(c.fields.get("workDay"));
        }
        require(expiry.compareTo(day) >= 0,"资质未覆盖计划作业日",409);
        var permit = map("destination",target,"scope",scope,"expiry",expiry,
                "basis",mandatory(c.note,"资质核验依据"),"by",c.account,"time",c.now);
        if ("pickup".equals(row.get("kind"))) {
            var matched=WaterMaterials.matchedPermit(c,row,day);
            if(matched!=null) {
                require(matched.get("id").equals(c.fields.get("permitId")) && expiry.equals(matched.get("expiry")),
                        "请按作业日选择匹配的许可版本",409);
                var file=history(matched,"files").getLast();
                permit.putAll(map("permitId",matched.get("id"),"permitNumber",matched.get("permitNumber"),
                        "validFrom",matched.get("validFrom"),"serial",matched.get("serial"),"materialId",file.get("id"),
                        "materialVersion",file.get("materialVersion")));
            } else permit.put("permitNumber",text(c.fields.get("permitNumber")));
            permit.put("workDay",day);
            var archive=new LinkedHashMap<>(permit);
            archive.remove("by");
            history(row,"permitHistory").add(archive);
        }
        if (c.simulated()) permit.put("simulated", true);
        row.put("permitCheck", permit);
        c.event(row,"接收资质核验",target+" · "+scope+" · "+expiry+" · "+c.note);
    }

    static String serviceDay(Map<String,Object> row) {
        String day = text(row.get("day"));
        if (day.isEmpty() && text(row.get("slot")).length()>=10) day = text(row.get("slot")).substring(0,10);
        return day.isEmpty() ? TODAY : day;
    }
}
