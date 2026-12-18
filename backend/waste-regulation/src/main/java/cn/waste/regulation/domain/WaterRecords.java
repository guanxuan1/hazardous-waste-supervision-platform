package cn.waste.regulation.domain;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

final class WaterRecords {
    private static final Set<String> APPLICATIONS = Set.of("filing", "agreement", "annual", "pickup");

    static void fill(Change c, Map<String,Object> r, String kind) {
        String unit = kind.equals("outlet") ? "处置单位" : "产废企业";
        var company = company(c,input(c,"company","申报单位"),unit);
        r.put("company", company.get("name"));
        r.put("zone", company.get("zone"));
        if (!APPLICATIONS.contains(kind)) r.put("status","已登记");
        switch (kind) {
            case "filing" -> {
                copy(c,r,"street","镇街","industry","行业","process","产水工艺","permit","批复文号","waterType","废水类别");
                r.put("limit",mass(c.fields.get("limit"),"批复年水量"));
            }
            case "agreement" -> {
                var target = company(c,input(c,"destination","处理中心"),"处置单位");
                r.put("destination",target.get("name"));
                r.put("expiry",validDate(c.fields.get("expiry")));
                require(text(r.get("expiry")).compareTo(TODAY)>=0,"合同有效期不能早于业务日");
                copy(c,r,"waterType","废水类别","reference","合同编号");
                unique(c,r,"reference");
            }
            case "annual" -> {
                copy(c,r,"year","年度","pollutants","主要污染物");
                require(text(r.get("year")).matches("[1-9][0-9]{3}"),"请填写四位年度");
                r.put("amount", mass(c.fields.get("amount"),"计划转移量"));
                r.put("limit", mass(c.fields.get("limit"),"批复年水量"));
                parent(c,r,"agreement","合同有效");
                unique(c,r,"parent","year");
            }
            case "pickup" -> {
                copy(c,r,"slot","上门时段","precautions","特性与注意事项");
                r.put("day",validDate(c.fields.get("day")));
                r.put("amount",mass(c.fields.get("amount"),"预约水量"));
                parent(c,r,"annual","通过审核");
            }
            case "monthly" -> monthly(c,r,"opening","generated","closing","water","power");
            case "outlet" -> {
                copy(c,r,"method","处理方式","outfall","排口及去向");
                monthly(c,r,"opening","treated","discharged","reuse","loss","closing");
            }
            case "quality" -> {
                copy(c,r,"reference","报告编号","indicator","检测指标","lab","检测单位","unit","计量单位");
                r.put("day", validDate(c.fields.get("day")));
                require(text(r.get("day")).compareTo(TODAY)<=0, "检测日期不能晚于业务日");
                r.put("reading",quantity(c.fields.get("reading"),"检测值",0,100000000));
                r.put("limit",quantity(c.fields.get("limit"),"对照值",0,100000000));
                unique(c,r,"company","reference","indicator");
            }
            default -> throw new RuleViolation(400,"不支持的单据");
        }
    }

    private static Map<String,Object> company(Change c, String name, String type) {
        var v = c.get("companies", name,"name");
        require(type.equals(v.get("type")) && "正常".equals(v.get("status")), "请选择正常的" + type);
        return v;
    }

    private static void monthly(Change c, Map<String,Object> r, String... keys) {
        String period = input(c,"period","月份");
        try { YearMonth.parse(period); }
        catch (DateTimeParseException e) { throw new RuleViolation(400,"月份格式应为 YYYY-MM"); }
        require(period.matches("[0-9]{4}-[0-9]{2}") && period.compareTo(TODAY.substring(0,7))<=0,"月份不能晚于业务月");
        r.put("period", period);
        for (String k : keys) {
            var n = quantity(c.fields.get(k),"月报读数",0,100000000);
            require(n.stripTrailingZeros().scale()<=3, "最多保留三位小数");
            r.put(k,n);
        }
        unique(c,r,"company","period");
    }

    private static void parent(Change c, Map<String,Object> r, String kind, String status) {
        String id = text(r.get("parent"));
        if (!r.containsKey("id")) id = input(c,"parent","关联单据");
        var p = c.get(KEY,id);
        require(kind.equals(p.get("kind")) && status.equals(p.get("status"))
                && r.get("company").equals(p.get("company")), "关联单据与申请主体或状态不符");
        var agreement = kind.equals("annual") ? c.get(KEY,text(p.get("parent"))) : p;
        String expiry = text(agreement.get("expiry"));
        require("合同有效".equals(agreement.get("status")) && expiry.compareTo(TODAY)>=0, "合同已失效");
        company(c,text(p.get("destination")),"处置单位");
        if (kind.equals("annual")) {
            String day = text(r.get("day"));
            require(day.startsWith(p.get("year")+"-") && day.compareTo(expiry)<=0, "预约日期应在计划年度及合同有效期内");
        } else {
            require(expiry.substring(0,4).compareTo(text(r.get("year")))>=0,"计划年度超出合同期限");
        }
        r.put("parent",id);
        r.put("destination",p.get("destination"));
        r.put("waterType",p.get("waterType"));
    }

    static void advance(Change c, Map<String,Object> r, String kind) {
        require(APPLICATIONS.contains(kind),"该记录仅供查询");
        String status=text(r.get("status"));
        boolean contract=kind.equals("agreement"), pickup=kind.equals("pickup");
        String waiting=contract||pickup?"处理中心确认":"审核中";
        String next;
        switch(c.action) {
            case "submit" -> {
                c.allow(ENTERPRISE);
                require(status.equals("草稿"), "请先保存草稿");
                next=waiting;
            }
            case "approve","reject" -> {
                c.allow(contract||pickup?CENTER:REVIEW);
                require(status.equals(waiting), "当前不在确认阶段");
                if (c.action.equals("reject")) {
                    mandatory(c.note,"退回原因");
                    next="退回修改";
                } else {
                    if (pickup) {
                        parent(c,r,"annual","通过审核");
                        copy(c,r,"carrier","承运单位","plate","运输车牌","driver","驾驶员","licence","运输证号");
                    }
                    if (kind.equals("annual")) parent(c,r,"agreement","合同有效");
                    if (contract) {
                        company(c,text(r.get("destination")),"处置单位");
                        require(text(r.get("expiry")).compareTo(TODAY)>=0,"合同已过期");
                    }
                    next=contract?"合同有效":pickup?"待转移":"通过审核";
                }
            }
            case "cancel" -> {
                c.allow(ENTERPRISE);
                require(contract && status.equals("合同有效"),"仅有效合同可申请注销");
                mandatory(c.note,"注销原因");
                next="注销待确认";
            }
            case "closeContract","retain" -> {
                c.allow(CENTER);
                require(contract && status.equals("注销待确认"),"请先提交注销申请");
                if(c.action.equals("closeContract")) {
                    var plans=c.rows(KEY).stream().filter(p->c.id.equals(p.get("parent"))).map(p->p.get("id")).toList();
                    require(c.rows(KEY).stream().noneMatch(t->plans.contains(t.get("parent"))
                            && Set.of("待转移","转移中").contains(t.get("status"))),"仍有待转移或转移中的联单，请先办理",409);
                }
                next=c.action.equals("retain")?"合同有效":"合同注销";
            }
            case "collect","receive" -> {
                boolean collect=c.action.equals("collect");
                c.allow(collect?"驾驶员":CENTER);
                require(pickup && status.equals(collect?"待转移":"转移中"),"请按顺序确认转移和接收");
                String day=validDate(c.fields.get("actualDay"));
                if (collect) parent(c,r,"annual","通过审核");
                require(day.compareTo(TODAY)<=0 && day.compareTo(collect?text(r.get("day")):text(r.get("collectDay")))>=0,
                        "实际日期应符合预约、收运、接收顺序且不晚于业务日");
                if(collect) {
                    var plan=c.get(KEY,text(r.get("parent")));
                    var agreement=c.get(KEY,text(plan.get("parent")));
                    require(day.startsWith(text(r.get("day")).substring(0,4)) && day.compareTo(text(agreement.get("expiry")))<=0,
                            "收水日期超出计划年度或合同期限");
                }
                r.put(collect?"collectDay":"receiveDay",day);
                r.put(collect?"collected":"received",mass(c.fields.get("actual"),"确认水量"));
                r.put(collect?"collectBy":"receiveBy",c.account);
                r.put(collect?"collectSource":"receiveSource",input(c,"sourceLabel","计量依据"));
                if(!collect && decimal(r.get("received")).compareTo(decimal(r.get("collected")))!=0) {
                    AlertWorkflow.alert(c,r,"收水联单量差",c.id+" 收运 "+measure(r.get("collected"))+
                        " 吨，接收 "+measure(r.get("received"))+" 吨","中风险","",c.id,"",true);
                }
                next=collect?"转移中":"已接收";
            }
            default -> throw new RuleViolation(400,"不支持的单据操作");
        }
        r.put("status", next);
        c.event(r, r.get("name")+" · "+next, c.note);
    }
}
