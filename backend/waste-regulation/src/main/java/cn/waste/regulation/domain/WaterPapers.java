package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

/** The branch reads the same authorized record. No external delivery or electronic signature is implied. */
final class WaterPapers {
    private WaterPapers() {}

    static Map<String,Object> latest(List<Map<String,Object>> records, Object centerId) {
        return records.stream().filter(d -> "waterTemplate".equals(d.get("kind")) && centerId.equals(d.get("companyId")))
                .max(Comparator.comparingInt(r -> decimal(r.get("serial")).intValue())).orElse(null);
    }

    static void publish(Change c) {
        c.allow(CENTER);
        require(c.id.isEmpty(),"请通过本单位模板入口发布");
        var company=WaterRecords.company(c,input(c,"company","处置企业"),"处置单位");
        require(ADMIN.equals(c.role) || Objects.equals(company.get("id"),c.actor.companyId()),"仅能发布本单位模板",403);
        String start=validDate(c.fields.get("effectiveDay"));
        require(start.compareTo(TODAY)<=0,"生效日期不得晚于当前业务日");
        var previous=latest(c.rows(KEY),company.get("id"));
        int serial=1;
        if (previous!=null) {
            require(start.compareTo(text(previous.get("effectiveDay")))>=0,"不得早于上一版本生效日");
            serial=decimal(previous.get("serial")).intValue()+1;
        }
        var template=map("version",company.get("id")+"-V"+serial,
                "title",input(c,"templateTitle","模板名称"),"terms",input(c,"terms","合同条款"),
                "effectiveDay",start,"publishedAt",c.now);
        var published=c.add(KEY,map("kind","waterTemplate","name","转移合同模板","status","已发布","serial",serial,
                "company",company.get("name"),"companyId",company.get("id"),"zone",company.get("zone"),"template",template));
        c.event(published,"发布废水合同模板",text(template.get("version")));
    }

    static void selectTemplate(Change c,Map<String,Object> row) {
        row.remove("contractTemplate");
        if (text(row.get("destination")).isEmpty()) return;
        var center=WaterRecords.company(c,text(row.get("destination")),"处置单位");
        row.put("destinationId",center.get("id"));
        var latest=latest(c.rows(KEY),center.get("id"));
        var template=latest==null?null:latest.get("template");
        if (template instanceof Map<?,?> published) {
            String expected=text(c.fields.get("templateVersion"));
            require(expected.isEmpty() || expected.equals(published.get("version")),"模板已变更，请刷新核对",409);
            row.put("contractTemplate",published);
        }
    }

    static void issue(Change c,Map<String,Object> r,String kind) {
        String number=switch(kind) {
            case "pickup" -> text(r.get("manifestNo"));
            case "annual" -> "JH-"+r.get("companyId")+"-"+r.get("id");
            default -> "HT-"+r.get("companyId")+"-"+r.get("id");
        };
        r.putIfAbsent("paperNo",number);
        r.putIfAbsent("issuedAt",c.now);
        r.put("paperVersion",1);
        if (!"annual".equals(kind)) file(c,r);
    }

    private static void file(Change c,Map<String,Object> row) {
        if (!text(row.get("filingReceipt")).isEmpty()) return;
        String zone=text(row.get("zone"));
        if (zone.isEmpty()) {
            row.put("filingProblem","缺少原单所属辖区，请先核实归属");
            return;
        }
        row.putAll(map("filingReceipt","BA-"+row.get("paperNo"),"filedAt",c.now,"filingOffice",zone+"分局"));
        row.remove("filingProblem");
    }

    static void retry(Change c,Map<String,Object> row) {
        c.allow(ENTERPRISE,CENTER);
        require(Set.of("agreement","pickup").contains(row.get("kind")) && !text(row.get("paperNo")).isEmpty(),
                "只可补送已签发的合同或联单",409);
        file(c,row);
        c.event(row,"核对平台内分局备案",text(row.getOrDefault("filingReceipt",row.get("filingProblem"))));
    }

    // Retain only transport facts, never duplicate signatures, raw files or hidden profile data.
    static void revision(Map<String,Object> r) {
        if (!r.containsKey("paperNo")) return;
        var copy = new LinkedHashMap<>(r);
        copy.keySet().retainAll(Set.of("id","kind","status","date","company","destination","agreementId",
                "parent","profileId","submittedAt","issuedAt","paperNo","paperVersion","day","slot","amount",
                "waterType","station","tripNo","stopIndex","plate","batchNo","siteDifference","differenceReason",
                "estimatedVolume","volumeSource","volumeChecked",
                "driver","licence","filingOffice","filingReceipt","filedAt","collectDay","collected",
                "driverSignedAt","receiveDay","received","receiverName","receiveId","receipt","disposed","destinationAfter",
                "handoverDecision","handoverAt","handoverAgent"));
        history(r,"paperHistory").add(copy);
        r.put("paperVersion",history(r,"paperHistory").size()+1);
    }

    static void handover(Change c,Map<String,Object> r) {
        c.allow(ENTERPRISE);
        boolean measured="待转移".equals(r.get("status")) && "已核验".equals(r.get("pickupStage"))
                && r.get("verifiedAmount")!=null;
        boolean collected=Set.of("转移中","已接收").contains(r.get("status")) && r.get("collected")!=null;
        require("pickup".equals(r.get("kind")) && (measured || collected)
                && !Set.of("已确认","待企业确认","对账待核实","待更正").contains(text(r.get("billing"))),"当前不可核对交接",409);
        boolean objection="disputeHandover".equals(c.action);
        require(!r.containsKey("handoverAt") || (objection && !r.containsKey("handoverAlert")),"已提交交接意见，请查看原记录",409);
        String reason=objection ? mandatory(c.note,"异议原因") : c.note;
        String decision=objection?"交接异议":"交接确认";
        revision(r);
        r.putAll(map("handoverDecision",decision,"handoverAt",c.now,"handoverBy",c.account,
                "handoverAgent",c.actor.name(),"handoverBasis",reason));
        if (objection) {
            var alert=AlertWorkflow.alert(c,r,"收水交接异议",reason,RegulationPolicy.grade(r),"",c.id,"",true);
            alert.put("handling","产业中心");
            r.put("handoverAlert",alert.get("id"));
        }
        c.event(r,decision,reason);
    }
}
