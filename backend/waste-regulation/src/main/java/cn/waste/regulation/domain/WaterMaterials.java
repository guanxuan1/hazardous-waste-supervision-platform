package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Keep screening, manual verification and a case statement as three separate histories. */
public final class WaterMaterials {
    private WaterMaterials() {}
    private static final String PERMIT="waterPermit";
    private static final String OK="核验通过";
    private static final String NORMAL="未发现明显痕迹";

    static void register(Change c, Map<String,Object> row, Map<String,Object> file) {
        if (!("dossiers".equals(c.key) || "alerts".equals(c.key)) || c.evidence()==null || !(WaterRecords.isWater(row) || PERMIT.equals(row.get("kind")) || "gridTask".equals(row.get("kind")))) return;
        String purpose=text(file.get("purpose"));
        int version=history(row,"materialHistory").stream().filter(v->purpose.equals(v.get("purpose"))).mapToInt(v->1).sum()+1;
        if (PERMIT.equals(row.get("kind"))) version+=decimal(row.get("serial")).intValue()-1;
        var scan=MaterialScreening.inspect(c.evidence(), c.now);
        file.putAll(map("materialNo","CL-"+row.get("id")+"-"+(history(row,"materialHistory").size()+1),
                "materialVersion",version, "screening",scan,"verification",NORMAL.equals(scan.get("status"))?"筛查完成":"待核验"));
        history(row,"materialHistory").add(map("fileId",file.get("id"),"purpose",purpose,"materialNo",file.get("materialNo"),
                "version",version,"time",c.now,"screening",scan));
    }

    public static void compareReplacement(Map<String,Object> row, cn.waste.regulation.domain.model.Evidence file, byte[] original) {
        String region=MaterialScreening.changedRegion(original,file.content());
        if (region.isEmpty()) return;
        var replacement=find(row,file.id());
        var scan=RegulationPolicy.mapFrom((Map<?,?>)replacement.get("screening"));
        scan.putAll(map("region",region,"reason","同分辨率原件与新版在局部区域存在差异，须核对实际更正内容","status","疑似修图"));
        replacement.putAll(map("screening",scan,"verification","待核验"));
        history(row,"materialHistory").getLast().put("screening",scan);
    }

    static void project(Actor actor,String kind,Map<String,Object> row) {
        if ("companies".equals(kind)) row.remove("registrationLicense");
        if (!"dossiers".equals(kind)) return;
        if (!AccessPolicy.isBranch(actor) && !ADMIN.equals(actor.role())) row.remove("materialHistory");
        if (row.get("permitHistory") instanceof List<?>) {
            var archive=history(row,"permitHistory").stream().map(e->{
                var copy=new LinkedHashMap<>(e);
                copy.remove("by");
                return copy;
            }).toList();
            row.put("permitHistory",archive);
        }
    }

    static boolean needsReview(Map<String,Object> row) {
        if (!(row.get("files") instanceof List<?>)) return false;
        return history(row,"files").stream().anyMatch(f->!f.containsKey("supersededBy")
                && Set.of("待核验","需补传").contains(text(f.get("verification"))));
    }

    static Map<String,Object> find(Map<String,Object> row, String id) {
        return history(row,"files").stream().filter(f->id.equals(f.get("id")))
                .findFirst().orElseThrow(()->new RuleViolation(403,"不得引用其他业务原件"));
    }

    private static void sameVersion(Change c,Map<String,Object> file) {
        require(text(file.get("materialVersion")).equals(mandatory(c.fields.get("materialVersion"),"材料版本")),"材料版本已变更",409);
    }

    static boolean command(Change c,Map<String,Object> row) {
        if (!"dossiers".equals(c.key)) return false;
        if ("publishPermit".equals(c.action)) {
            publishPermit(c);
            return true;
        }
        if (row==null) return false;
        if ("pickup".equals(row.get("kind")) && "submit".equals(c.action))
            requirePermit(c,row,RegulationPolicy.serviceDay(row));
        if ("deleteFile".equals(c.action) && WaterRecords.isWater(row)) {
            var target=find(row,text(c.fields.get("fileId")));
            require(!target.containsKey("supersededBy") && !target.containsKey("references")
                    && !"工单补证".equals(target.get("purpose")) &&
                    !Set.of("需补传","待核验").contains(text(target.get("verification"))),"请补传新版本，原件不可删除",409);
        }
        if (Set.of("approve","reconcile","settle","gridDecide").contains(c.action))
            require(!needsReview(row),"请先完成人工材料核验，补齐所需原件",409);
        if (!Set.of("reviewMaterial","replaceMaterial","referenceMaterial","screenMaterial").contains(c.action)) return false;
        require(WaterRecords.isWater(row) || PERMIT.equals(row.get("kind")) || "gridTask".equals(row.get("kind")),"不适用材料核验");
        var file=find(row,mandatory(c.fields.get("fileId"),"原件编号"));
        sameVersion(c,file);
        boolean active=!file.containsKey("supersededBy");
        String ref=file.get("materialNo")+" · V"+file.get("materialVersion");
        if ("reviewMaterial".equals(c.action) || "screenMaterial".equals(c.action)) {
            c.allow("审批员","核查员","复核员");
            if ("screenMaterial".equals(c.action)) {
                String status=mandatory(c.fields.get("status"),"检测结果");
                require(Set.of("疑似生成","疑似修图","无法判定","检测失败","检测超时",NORMAL).contains(status),"检测结果不支持");
                boolean late=!active || file.containsKey("verificationAt") || file.containsKey("referencedAt");
                var page=quantity(c.fields.get("page"),"页码",1,9999);
                require(page.stripTrailingZeros().scale()<=0,"页码应为整数");
                var scan=map("status",status,"page",page.intValue(),
                        "region",mandatory(c.fields.get("region"),"疑点位置"),"model",mandatory(c.fields.get("model"),"模型版本"),
                        "reason",mandatory(c.note,"结果依据"),"time",c.now,"source","登记","late",late);
                history(file,"screenHistory").add(scan);
                if (!late) {
                    file.put("screening",scan);
                    file.put("verification","待核验");
                }
                c.event(row,late?"归档迟到结果":"登记检测结果",ref+" · "+status);
                return true;
            }
            require(active && !OK.equals(file.get("verification")) && !"需补传".equals(file.get("verification")),"已核验或已换版",409);
            String decision=mandatory(c.fields.get("decision"),"核验结论");
            require(Set.of(OK,"需补传").contains(decision),"请核对处理方式");
            var note=mandatory(c.note,"核验依据或补传要求");
            var verification=map("decision",decision,"time",c.now,"reviewer",c.actor.name(),"basis",note);
            if ("需补传".equals(decision)) {
                boolean reuse="可引用同用途合格原件".equals(c.fields.get("replacement"));
                verification.put("allowReference",reuse);
                file.put("allowReference",reuse);
            }
            history(file,"verifications").add(verification);
            file.putAll(map("verification",decision,"verificationAt",c.now,"verificationNote",note));
            c.event(row,"人工核验材料",ref+" · "+decision+" · "+note);
            return true;
        }
        require(active && (ADMIN.equals(c.role) || c.account.equals(file.get("account"))
                || "企业经办人".equals(c.role) && Objects.equals(c.actor.companyId(),row.get("companyId")) && "企业经办人".equals(file.get("role"))
                || "处置员".equals(c.role) && "处置员".equals(file.get("role")) &&
                   (Objects.equals(c.actor.companyId(),row.get("companyId"))||Objects.equals(c.actor.companyId(),row.get("destinationId")))),
                "仅原件所属单位可办理本材料",403);
        if ("referenceMaterial".equals(c.action)) {
            String targetId=text(c.fields.get("targetId"));
            require(OK.equals(file.get("verification")) && !Boolean.TRUE.equals(c.fields.get("correction"))
                    && (!targetId.isEmpty() || Set.of("草稿","退回修改").contains(row.get("status"))),
                    "仅补交可引用同一业务合格原件，更正换版请上传新件",409);
            if (!targetId.isEmpty()) {
                var target=find(row,targetId);
                require(!target.containsKey("supersededBy") && "需补传".equals(target.get("verification"))
                        && Boolean.TRUE.equals(target.get("allowReference")) && Objects.equals(target.get("purpose"),file.get("purpose"))
                        && Objects.equals(target.get("role"),file.get("role")),"仅可沿用相同用途且允许引用的合格原件",409);
                target.put("supersededBy",file.get("id"));
            }
            file.putAll(map("referencedAt",c.now,"verification","待核验"));
            history(file,"references").add(map("id",file.get("id"),"targetId",targetId,"version",file.get("materialVersion"),"time",c.now,"basis",mandatory(c.note,"引用依据")));
            c.event(row,"引用合格原件待核验",ref+" · "+c.note);
        } else {
            require("需补传".equals(file.get("verification")) || Set.of("退回修改","草稿").contains(row.get("status")),
                    "当前不允许替换原件",409);
            require(!"已确认".equals(row.get("billing")),"已对账原件不得替换",409);
            if ("gridTask".equals(row.get("kind"))) require(text(c.fields.get("dataURL")).startsWith("data:image/"),"巡查补拍须上传现场原图");
            c.upload(row,text(file.get("purpose")));
            require(c.evidence()!=null,"更正或补拍须上传新原件",409);
            var replacement=history(row,"files").getLast();
            file.put("supersededBy",replacement.get("id"));
            replacement.put("replaces",file.get("id"));
            replacement.put("verification","待核验");
            c.event(row,"补传原件重新筛查",ref+" → "+replacement.get("materialNo"));
        }
        return true;
    }

    static void caseEvidence(Change c,Map<String,Object> row,Map<String,Object> issue,Map<String,Object> statement) {
        String original=text(c.fields.get("fileId"));
        Map<String,Object> file;
        if (original.isEmpty()) {
            c.upload(row,"工单补证");
            require(c.evidence()!=null,"补证须提交新原件，已有合格原件请引用",409);
            file=history(row,"files").getLast();
            file.put("verification","待核验");
        } else {
            require(text(c.fields.get("dataURL")).isEmpty() && !Boolean.TRUE.equals(c.fields.get("correction")),
                    "更正或补拍须上传新件");
            file=find(row,original);
            sameVersion(c,file);
            require(ADMIN.equals(c.role) || c.role.equals(file.get("role")) && (c.actor.company().equals(row.get("company"))
                    || c.actor.company().equals(row.get("destination")) || c.account.equals(file.get("account"))),
                    "不得引用非本单位原件",403);
            require(OK.equals(file.get("verification")) && !file.containsKey("supersededBy"),"仅能引用已核验的有效原件",409);
            file.putAll(map("referencedAt",c.now,"verification","待核验"));
            history(file,"references").add(map("issue",issue.get("id"),"time",c.now,"version",file.get("materialVersion"),"basis",c.note));
        }
        statement.putAll(map("fileId",file.get("id"),"materialNo",file.get("materialNo"),"version",file.get("materialVersion")));
        c.touch("dossiers",row);
        c.event(row,original.isEmpty()?"上传工单补证":"工单引用原件待核验",
                issue.get("id")+" · "+file.get("materialNo")+" · V"+file.get("materialVersion"));
    }

    static void requireCaseReview(Map<String,Object> issue,Map<String,Object> record) {
        for (var item:history(issue,"statements")) {
            if (!item.containsKey("fileId")) continue;
            var file=find(record,text(item.get("fileId")));
            while (file.containsKey("supersededBy")) file=find(record,text(file.get("supersededBy")));
            require(OK.equals(file.get("verification")),"请先核验本工单补证原件",409);
        }
    }

    private static void publishPermit(Change c) {
        c.allow("处置员");
        require(c.id.isEmpty(),"请从本单位许可入口登记");
        var org=WaterRecords.company(c,mandatory(c.fields.get("company"),"处置单位"),"处置单位");
        require(ADMIN.equals(c.role)||org.get("id").equals(c.actor.companyId()),"只能维护本单位许可",403);
        String ref=mandatory(c.fields.get("permitNumber"),"许可编号"), start=validDate(c.fields.get("validFrom")), end=validDate(c.fields.get("expiry"));
        require(start.compareTo(end)<=0,"有效期不正确");
        String type=mandatory(c.fields.get("waterType"),"核准废水类别");
        var previous=permits(c,org.get("id"),type);
        require(previous.stream().noneMatch(p->start.equals(p.get("validFrom"))),"同日同类别已有版本",409);
        var row=c.add("dossiers",map("kind",PERMIT,"name","接收许可","company",org.get("name"),"companyId",org.get("id"),
                "status","已登记","zone",org.get("zone"),"permitNumber",ref,"validFrom",start,"expiry",end,
                "serial",previous.size()+1,"waterType",type,"files",new ArrayList<>(),"events",new ArrayList<>()));
        c.upload(row,"接收许可");
        c.event(row,"登记接收许可",ref+" · "+type+" · V"+row.get("serial"));
    }

    static List<Map<String,Object>> permits(Change c,Object id,String type) {
        return c.rows("dossiers").stream().filter(d->PERMIT.equals(d.get("kind")) && Objects.equals(id,d.get("companyId"))
                && type.equals(d.get("waterType"))).toList();
    }

    static Map<String,Object> matchedPermit(Change c,Map<String,Object> row,String day) {
        var org=c.get("companies",text(row.get("destination")),"name");
        var candidates=permits(c,org.get("id"),text(row.get("waterType")));
        if (candidates.isEmpty() && c.rows("dossiers").stream().noneMatch(d -> PERMIT.equals(d.get("kind")) && org.get("id").equals(d.get("companyId")))) return null;
        var matched=candidates.stream().filter(d->day.compareTo(text(d.get("validFrom")))>=0)
                .max(Comparator.comparing(d->text(d.get("validFrom"))))
                .orElseThrow(()->new RuleViolation(409,"作业日和废水类别没有匹配的接收许可"));
        require(day.compareTo(text(matched.get("expiry")))<=0,"作业日接收许可已过期",409);
        require(!needsReview(matched),"接收许可材料待核验",409);
        return matched;
    }

    static void requirePermit(Change c,Map<String,Object> row,String day) {
        var permit=matchedPermit(c,row,day);
        if (permit==null) return;
        require(row.get("permitCheck") instanceof Map<?,?> p && permit.get("id").equals(p.get("permitId"))
                && history(permit,"files").getLast().get("id").equals(p.get("materialId")),
                "许可或材料版本变化，请按作业日重新核验",409);
    }
}
