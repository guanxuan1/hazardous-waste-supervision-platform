package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

final class WaterRecords {
    private static final Set<String> APPLICATIONS=Set.of("filing","change","agreement","annual","pickup","quality");
    private static final Set<String> EDITABLE=Set.of("草稿","退回修改");

    static boolean application(String kind) { return APPLICATIONS.contains(kind); }

    static boolean isWater(Map<String,Object> row) {
        String kind=text(row.get("kind"));
        return application(kind) || "monthly".equals(kind) || "outlet".equals(kind);
    }

    static Map<String,Object> company(Change c, String name, String type) {
        var v=c.get("companies",mandatory(name,"单位"),"name");
        require(type.equals(v.get("type")) && "正常".equals(v.get("status")),"请选择正常的"+type);
        return v;
    }

    static void monthly(Change c, Map<String,Object> r, String kind) {
        boolean outlet="outlet".equals(kind);
        String name=input(c,"company","申报单位");
        String type=outlet?text(c.get("companies",name,"name").get("type")):"产废企业";
        require(Set.of("处置单位","产废企业").contains(type),"排放主体不适用");
        var org=company(c,name,type);
        String period=input(c,"period","月份");
        try { YearMonth.parse(period); }
        catch (DateTimeParseException e) { throw new RuleViolation(400,"月份格式应为 YYYY-MM"); }
        require(period.matches("[0-9]{4}-[0-9]{2}") && period.compareTo(TODAY.substring(0,7))<=0,"月份不能晚于业务月");
        r.putAll(map("company",name,"companyId",org.get("id"),"zone",org.get("zone"),"period",period,"status","已登记"));
        if (outlet) copy(c,r,"method","处理方式","outfall","排口及去向");
        String keys=outlet?"opening treated discharged reuse loss closing":"opening generated closing water power";
        for (String k : keys.split(" ")) {
            var n=quantity(c.fields.get(k),"月报读数",0,100000000);
            require(n.stripTrailingZeros().scale()<=3, "最多保留三位小数");
            r.put(k,n);
        }
        unique(c,r,"company","period");
    }

    private static void save(Change c, Map<String,Object> row, String kind, String title) {
        c.allow(ENTERPRISE);
        String name=input(c,"company","申报单位");
        var org=company(c,name,"产废企业");
        boolean created = row == null;
        Object previousType = created ? null : row.get("waterType");
        if (row!=null) {
            require(EDITABLE.contains(row.get("status")),"请先撤回或等待退回再编辑",409);
            require(!("草稿".equals(row.get("status")) && row.containsKey("requestedAt")),"请先撤回核查再编辑",409);
            require(name.equals(row.get("company")),"不可更换申请主体");
        } else {
            row=c.add(KEY,map("kind",kind,"name",title,"events",new ArrayList<>(),"files",new ArrayList<>()));
        }
        row.putAll(map("status","草稿","note",c.note,"company",name,"companyId",org.get("id"),"zone",org.get("zone"),
                "workflowVersion",2));
        row.keySet().removeAll(Set.of("dailyLimit","exceeds","destinationId","profileId","profileVersion","requestedAt",
                "policy","permitCheck","determinationBasis","determinedBy","determinedAt","resumeStatus"));
        WaterForms.read(c,row,kind);
        if (kind.equals("agreement")) {
            if (text(row.get("reference")).isEmpty()) row.put("reference","HT-"+row.get("id"));
            if (!text(row.get("destination")).isEmpty())
                row.put("destinationId",company(c,text(row.get("destination")),"处置单位").get("id"));
        }
        if (kind.equals("annual") || kind.equals("pickup")) {
            row.keySet().removeAll(Set.of("destination","limit","items","contractAmount","expiry","start","agreementId"));
            if (!text(row.get("parent")).isEmpty()) link(c,row,kind,false);
        }
        if (kind.equals("change")) {
            var base=WaterForms.approved(c,row);
            require(base!=null && base.get("id").equals(row.get("parent")),"请选择当前生效的企业资料",409);
        }
        if (kind.equals("quality") && !text(row.get("year")).isEmpty()) unique(c,row,"company","year");
        if ("pickup".equals(kind)) {
            if (created || text(row.get("batchNo")).isEmpty()) BatchIndex.issue(c.snapshot(), row);
            else BatchIndex.reviseDraft(c, row, name, previousType);
        }
        c.event(row,"保存"+title,c.note);
    }

    /** Resolve all upstream properties on the server. Never accept a client-supplied counterparty or approval limit. */
    private static void link(Change c, Map<String,Object> row, String kind, boolean complete) {
        boolean pickup="pickup".equals(kind);
        var parent=c.get(KEY,mandatory(row.get("parent"),"关联单据"));
        require((pickup?"annual":"agreement").equals(parent.get("kind"))
                && (pickup?"通过审核":"合同有效").equals(parent.get("status"))
                && row.get("company").equals(parent.get("company")),"关联单据与申请主体或状态不符");
        var agreement=pickup?c.get(KEY,text(parent.get("parent"))):parent;
        String start=text(agreement.get("start")), expiry=text(agreement.get("expiry"));
        boolean released=pickup && Set.of("verifyPickup","collect").contains(c.action) && "待转移".equals(row.get("status"))
                && "注销待确认".equals(agreement.get("status"));
        require("agreement".equals(agreement.get("kind")) && row.get("company").equals(agreement.get("company"))
                && ("合同有效".equals(agreement.get("status")) || released) && expiry.compareTo(TODAY)>=0,"合同已失效");
        String destination=text(agreement.get("destination"));
        var target=company(c,destination,"处置单位");
        require(destination.equals(parent.get("destination")),"请核对合同对应的处理中心");
        row.putAll(map("destination",destination,"destinationId",target.get("id"),"expiry",expiry,
                "start", start,"agreementId",agreement.get("id")));
        for (String key:List.of("profileId","profileVersion")) if (agreement.containsKey(key)) row.put(key,agreement.get(key));
        String type=text(row.get("waterType"));
        if (agreement.get("items") instanceof List<?> items && !items.isEmpty()) {
            var lines=history(agreement,"items");
            String selected=type.isEmpty()?text(lines.getFirst().get("waterType")):type;
            var found=lines.stream().filter(i -> selected.equals(i.get("waterType"))).findFirst()
                    .orElseThrow(() -> new RuleViolation(400,"该废水类别未在合同中签订"));
            row.put("waterType",selected);
            row.put("limit",found.get("limit"));
            row.put("contractAmount",found.get("contractAmount"));
            row.put("items",lines);
        } else {
            String selected=text(parent.get("waterType"));
            require(type.isEmpty() || type.equals(selected),"废水类别与关联单据不符");
            row.put("waterType",selected);
            Object limit=parent.get("limit");
            if (!pickup && limit==null) {
                var prior=WaterForms.approved(c,row);
                if (prior!=null) {
                    if (prior.get("waterTypes") instanceof List<?>) {
                        for (var line : history(prior,"waterTypes"))
                            if (selected.equals(line.get("waterType"))) limit=line.get("limit");
                    } else if (selected.equals(prior.get("waterType"))) limit=prior.get("limit");
                    row.put("profileId",prior.get("id"));
                    row.put("profileVersion",prior.getOrDefault("profileVersion",1));
                }
            }
            row.put("limit",limit);
        }
        if (!complete) return;
        if (pickup) {
            require(Objects.equals(parent.get("waterType"),row.get("waterType")),"请按年度计划的废水类别申请转移");
            var day=validDate(row.get("day"));
            require(day.startsWith(parent.get("year")+"-") && day.compareTo(start)>=0 && day.compareTo(expiry)<=0,
                    "预约日期应在计划年度及合同有效期内");
            mandatory(row.get("slot"),"预约时段");
            mandatory(row.get("precautions"),"特性与注意事项");
            if (row.containsKey("workflowVersion")) mandatory(row.get("declarationBasis"),"转移依据或待核查原因");
            mass(row.get("amount"),"预约水量");
        } else {
            String year=mandatory(row.get("year"),"计划年度");
            require(year.matches("[1-9][0-9]{3}"),"请填写四位年度");
            require((year+"-12-31").compareTo(start)>=0 && (year+"-01-01").compareTo(expiry)<=0,"计划年度超出合同期限");
            mandatory(row.get("pollutants"),"主要污染物");
            mass(row.get("amount"),"计划转移量");
            if (Boolean.TRUE.equals(row.get("historical"))) WaterForms.requiredFile(row,"已审核申报表");
            unique(c,row,"parent","year");
        }
    }

    private static void check(Change c, Map<String,Object> row, String kind) {
        company(c,text(row.get("company")),"产废企业");
        switch (kind) {
            case "filing","change" -> WaterForms.profile(c,row);
            case "agreement" -> WaterForms.agreement(c,row);
            case "quality" -> WaterForms.quality(c,row);
            case "annual","pickup" -> link(c,row,kind,true);
            default -> throw new RuleViolation(400,"不支持的申请");
        }
    }

    private static void approveProfile(Change c, Map<String,Object> row) {
        var previous=WaterForms.approved(c,row);
        int version=1;
        if (previous!=null) {
            version=decimal(previous.getOrDefault("profileVersion",1)).intValue()+1;
            previous.put("effective",false);
            c.touch(KEY,previous);
        }
        row.putAll(map("effective",true,"profileVersion",version,"approvedAt",c.now));
    }

    private static void upload(Change c, Map<String,Object> row, boolean pickup) {
        if (pickup) c.allow(ENTERPRISE,CENTER,"驾驶员");
        else {
            c.allow(ENTERPRISE);
            require(EDITABLE.contains(row.get("status")),"已提交资料不可替换，请先撤回或补正",409);
        }
        c.event(row,"上传佐证",c.upload(row));
    }

    private static void schedule(Change c, Map<String,Object> r) {
        String workDay=validDate(c.fields.get("workDay"));
        var plan=c.get(KEY,text(r.get("parent")));
        require(workDay.startsWith(plan.get("year")+"-") && workDay.compareTo(text(r.get("day")))>=0
                && workDay.compareTo(text(r.get("start")))>=0
                && workDay.compareTo(text(r.get("expiry")))<=0,"作业日期须在计划年度及合同有效期内");
        require(r.get("permitCheck") instanceof Map<?,?> p && workDay.compareTo(text(p.get("expiry")))<=0,
                "接收资质未覆盖回复作业日期",409);
        r.putAll(map("workDay",workDay,"workSlot",input(c,"workSlot","作业时段"),"repliedAt",c.now));
        r.putIfAbsent("replyDay",TODAY);
    }

    static boolean centerDispatcher(Actor actor, Map<String,Object> r) {
        return "调度员".equals(actor.role()) && !text(actor.companyId()).isEmpty()
                && "pickup".equals(r.get("kind")) && "处理中心确认".equals(r.get("status"))
                && actor.companyId().equals(r.get("destinationId")) && actor.company().equals(r.get("destination"));
    }

    private static void dispatch(Change c, Map<String,Object> r) {
        link(c,r,"pickup",true);
        Clearance.requireReady(c.snapshot(),r);
        mandatory(c.note,"收水人工派车依据");
        if (!text(c.fields.get("workDay")).isEmpty()) schedule(c,r);
        if (!r.containsKey("repliedAt")) r.putAll(map("workDay",r.get("day"),"workSlot",r.get("slot"),"repliedAt",c.now,"replyDay",TODAY));
        copy(c,r,"carrier","承运单位","plate","运输车牌","driver","驾驶员","licence","运输证号");
        var matches=c.rows("people").stream().filter(p -> "驾驶员".equals(p.get("role"))
                && r.get("driver").equals(p.get("name"))).toList();
        require(matches.size()==1 && "正常".equals(matches.getFirst().get("status"))
                && text(matches.getFirst().get("expiry")).compareTo(text(r.get("workDay")))>=0,"请核对驾驶员档案、所属单位及资质");
        require(r.get("destination").equals(matches.getFirst().get("company")),"请选择接收中心所属驾驶员",403);
        if ("调度员".equals(c.role)) {
            require(centerDispatcher(c.actor,r) && c.actor.company().equals(r.get("carrier")),
                    "仅可为本中心安排本单位承运的拉水申请",403);
            var vehicle=c.get("vehicles",text(r.get("plate")),"plate");
            require(r.get("driver").equals(vehicle.get("driver")),"所选车辆与驾驶员档案不一致",409);
            require("在线".equals(vehicle.get("status")) && text(vehicle.get("expiry")).compareTo(text(r.get("workDay")))>=0,
                    "请选择在线且作业日资质有效的车辆",409);
        }
        r.put("driverId",matches.getFirst().get("id"));
        r.put("driverCompany",matches.getFirst().get("company"));
        r.put("manifestNo","LS-"+r.get("id"));
        // Only new dispatches enter the driver sequence. Older manifests keep their recorded progress.
        r.put("pickupFlowVersion",2);
        r.put("pickupStage","待接单");
    }

    private static void driverStep(Change c, Map<String,Object> r) {
        c.allow("驾驶员");
        boolean accept="acceptPickup".equals(c.action);
        require("pickup".equals(r.get("kind")) && "待转移".equals(r.get("status"))
                && (accept?"待接单":"已接单").equals(r.get("pickupStage")),"请按接单、到达的顺序办理，不能重复确认",409);
        Clearance.requireReady(c.snapshot(),r);
        if (!accept) {
            require(text(r.get("workDay")).compareTo(TODAY)<=0,"未到作业日期，不能确认到达",409);
        }
        r.put("pickupStage",accept?"已接单":"已到达");
        r.put(accept?"acceptedAt":"arrivedAt",c.now);
        c.event(r,accept?"驾驶员接单":"驾驶员到达",r.get("plate")+" · "+r.get("driver")+" · "+r.get("company")+" "+c.note);
    }

    static boolean verifyBeforePhoto(Map<String,Object> r) {
        return "2".equals(text(r.get("pickupFlowVersion")));
    }

    static void requireSiteCheck(Map<String,Object> r) {
        if (verifyBeforePhoto(r)) {
            require("已核验".equals(r.get("pickupStage")) && r.containsKey("verifiedAt"),
                    "请驾驶员先接单、确认到达并核验类别与水量",409);
        } else if (r.containsKey("pickupStage")) {
            require("已到达".equals(r.get("pickupStage")),"请驾驶员先接单并确认到达",409);
        }
    }

    private record Measurement(String day, String type, BigDecimal amount, String source) {
        String detail(String note) {
            return day+" · "+type+" · "+measure(amount)+" 吨 · "+source+(note.isEmpty()?"":" · "+note);
        }
    }

    private static Measurement measurement(Change c, Map<String,Object> r, boolean collect) {
        boolean confirmed=collect && verifyBeforePhoto(r) && "collect".equals(c.action);
        // A confirmation can omit all four inputs. Reject any attempt to replace the on-site measurement.
        var fields=c.fields;
        if (confirmed) {
            var saved=map("actualType",r.get("verifiedType"),"actual",r.get("verifiedAmount"),
                    "actualDay",r.get("verifiedDay"),"sourceLabel",r.get("verifiedSource"));
            for (var item:saved.entrySet()) {
                var key=item.getKey();
                if (!fields.containsKey(key)) continue;
                boolean same="actual".equals(key)
                        ? mass(fields.get(key),"核验水量").compareTo(decimal(item.getValue()))==0
                        : text(fields.get(key)).equals(item.getValue());
                require(same,"确认收水必须沿用现场核验记录",409);
            }
            fields=saved;
        }
        String day=validDate(fields.get("actualDay"));
        require(fields.get("actualType") instanceof String,"请选择实际废水类别");
        String type=mandatory(fields.get("actualType"),"实际废水类别");
        require(type.equals(r.get("waterType")) && (collect || r.get("collectType")==null || type.equals(r.get("collectType"))),
                "实际废水类别与联单不符，请暂停交接并核查",409);
        String earliest=collect?text(r.getOrDefault("workDay",r.get("day"))):text(r.get("collectDay"));
        require(day.compareTo(TODAY)<=0 && day.compareTo(earliest)>=0,
                "实际日期应符合预约、收运、接收顺序且不晚于业务日");
        if (collect) {
            require(day.startsWith(text(r.get("day")).substring(0,4)) && day.compareTo(text(r.get("expiry")))<=0,
                    "收水日期超出计划年度或合同期限");
            require(day.compareTo(text(((Map<?,?>)r.get("permitCheck")).get("expiry")))<=0,"收水日期超出接收资质期限");
        }
        return new Measurement(day,type,mass(fields.get("actual"),"确认水量"),mandatory(fields.get("sourceLabel"),"计量依据"));
    }

    private static void verifyPickup(Change c, Map<String,Object> r) {
        c.allow("驾驶员");
        require("pickup".equals(r.get("kind")) && "待转移".equals(r.get("status")) && verifyBeforePhoto(r)
                && "已到达".equals(r.get("pickupStage")),"仅可在确认到达后核验一次类别与水量",409);
        link(c,r,"pickup",true);
        Clearance.requireReady(c.snapshot(),r);
        var m=measurement(c,r,true);
        r.putAll(map("pickupStage","已核验","verifiedDay",m.day(),"verifiedType",m.type(),"verifiedAmount",m.amount(),
                "verifiedSource",m.source(),"verifiedAt",c.now,"verifiedBy",c.account));
        c.event(r,"核验类别与水量",m.detail(c.note));
    }

    private static String confirmQuantity(Change c, Map<String,Object> r) {
        boolean collect=c.action.equals("collect");
        c.allow(collect?"驾驶员":CENTER);
        require("pickup".equals(r.get("kind")) && (collect?"待转移":"转移中").equals(r.get("status")),"请按顺序确认转移和接收");
        if (collect) {
            requireSiteCheck(r);
            link(c,r,"pickup",true);
            Clearance.handover(c,r);
        }
        var m=measurement(c,r,collect);
        r.put(collect?"collectType":"receiveType",m.type());
        r.put(collect?"collectDay":"receiveDay",m.day());
        r.put(collect?"collected":"received",m.amount());
        r.put(collect?"collectBy":"receiveBy",c.account);
        r.put(collect?"collectSource":"receiveSource",m.source());
        if (collect && r.containsKey("pickupStage")) r.put("pickupStage","已收水");
        if (!collect && decimal(r.get("received")).compareTo(decimal(r.get("collected")))!=0) {
            AlertWorkflow.alert(c,r,"收水联单量差",c.id+" 收运 "+measure(r.get("collected"))+
                    " 吨，接收 "+measure(r.get("received"))+" 吨",RegulationPolicy.grade(r),"",c.id,"",true);
        }
        return m.detail(c.note);
    }

    static void apply(Change c, Map<String,Object> r, String kind, String title) {
        if ("save".equals(c.action)) {
            save(c,r,kind,title);
            return;
        }
        require(r!=null,"请选择办理记录");
        String status=text(r.get("status"));
        boolean contract=kind.equals("agreement"), pickup=kind.equals("pickup");
        String waiting=contract||pickup?"处理中心确认":"审核中";
        String detail=c.note;
        String next;
        switch (c.action) {
            case "upload" -> { upload(c,r,pickup); return; }
            case "deleteFile" -> {
                c.allow(ENTERPRISE);
                require(EDITABLE.contains(status),"仅草稿或退回记录允许移除附件",409);
                String fileId=input(c,"fileId","附件编号");
                var file=history(r,"files").stream().filter(f -> fileId.equals(f.get("id"))).findFirst()
                        .orElseThrow(() -> new RuleViolation(404,"找不到指定附件"));
                history(r,"files").remove(file);
                history(r,"detached").add(map("id",fileId,"name",file.get("name"),"sha256",file.get("sha256")));
                c.event(r,"移除附件",fileId);
                return;
            }
            case "delete" -> {
                c.allow(ENTERPRISE);
                require("草稿".equals(status) && !r.containsKey("submission") && !r.containsKey("requestedAt"),
                        "仅可删除未发起办理的草稿",409);
                c.event(r,"删除草稿",title);
                c.delete();
                return;
            }
            case "requestCheck" -> {
                c.allow(ENTERPRISE);
                require(pickup && status.equals("草稿") && !RegulationPolicy.determined(r),"请先保存未核定的申请草稿",409);
                check(c,r,kind);
                c.fields.put("objectClass",r.get("objectClass"));
                c.fields.put("certainty",r.get("certainty"));
                c.fields.put("declarationBasis",r.get("declarationBasis"));
                RegulationPolicy.declare(c,r,RegulationPolicy.WATER);
                r.put("requestedAt",c.now);
                c.event(r,"发起核查",c.note);
                return;
            }
            case "submit" -> {
                c.allow(ENTERPRISE);
                require(status.equals("草稿"),"请先保存草稿");
                check(c,r,kind);
                if (pickup) Clearance.requireReady(c.snapshot(),r);
                next=waiting;
                WaterInbox.submitted(c,r,waiting);
            }
            case "approve","reject" -> {
                if (!("approve".equals(c.action) && centerDispatcher(c.actor,r)))
                    c.allow(contract||pickup?CENTER:REVIEW);
                require(status.equals(waiting),"当前不在确认阶段");
                if (c.action.equals("reject")) {
                    r.put("returnItems",text(c.fields.get("returnItems")));
                    r.put("returnReason",mandatory(c.note,"退回原因"));
                    next="退回修改";
                } else {
                    if (pickup) dispatch(c,r);
                    else if (contract) {
                        company(c,text(r.get("destination")),"处置单位");
                        if (!Boolean.TRUE.equals(r.get("historical"))) require(text(r.get("expiry")).compareTo(TODAY)>=0,"合同已过期");
                    } else {
                        check(c,r,kind);
                        if (kind.equals("filing") || kind.equals("change")) approveProfile(c,r);
                        if (kind.equals("quality")) {
                            require(Boolean.TRUE.equals(c.fields.get("cmaChecked")),"请核对报告原件的 CMA 章");
                            r.putAll(map("cmaChecked",true,"filingReceipt","BA-"+c.id,"filedAt",c.now));
                        }
                    }
                    next=switch(kind) {
                        case "agreement" -> text(r.get("expiry")).compareTo(TODAY)<0?"合同已到期":"合同有效";
                        case "pickup" -> "待转移";
                        case "quality" -> "已备案";
                        default -> "通过审核";
                    };
                }
            }
            case "withdraw" -> {
                c.allow(ENTERPRISE);
                require(status.equals(waiting) || (pickup && (RegulationPolicy.HOLD.equals(status)
                        || ("草稿".equals(status) && RegulationPolicy.determined(r)))),"当前阶段不能撤回",409);
                r.keySet().removeAll(Set.of("policy","permitCheck","determinationBasis","determinedAt","determinedBy",
                        "requestedAt","workDay","workSlot","repliedAt","replyDay","dueDay","transferDueDay","readyAt","resumeStatus"));
                if (pickup && "已判定".equals(r.get("certainty"))) r.put("certainty","申请核定");
                r.put("withdrawnAt",c.now);
                next="草稿";
            }
            case "remind" -> {
                c.allow(ENTERPRISE);
                require(pickup && (status.equals(waiting) || status.equals(RegulationPolicy.HOLD)
                        || ("草稿".equals(status) && r.containsKey("requestedAt") && !Clearance.permitted(r))),
                        "当前没有可催办的申请",409);
                r.put("reminderCount",decimal(r.getOrDefault("reminderCount",0)).intValue()+1);
                r.put("remindedAt",c.now);
                c.event(r,"催单",("处理中心确认".equals(status)?r.get("destination"):r.get("zone")+"审批员")+" · "+c.note);
                return;
            }
            case "reply" -> {
                if (!centerDispatcher(c.actor,r)) c.allow(CENTER);
                require(pickup && status.equals(waiting),"当前不能回复作业时间",409);
                link(c,r,kind,true);
                schedule(c,r);
                c.event(r,"回复作业时间",r.get("workDay")+" "+r.get("workSlot")+" "+c.note);
                return;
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
                if (c.action.equals("closeContract")) {
                    var plans=c.rows(KEY).stream().filter(p->c.id.equals(p.get("parent"))).map(p->p.get("id")).toList();
                    require(c.rows(KEY).stream().noneMatch(t->plans.contains(t.get("parent"))
                            && Set.of("待转移","转移中").contains(t.get("status"))),"仍有待转移或转移中的联单，请先办理",409);
                }
                next=c.action.equals("retain")?"合同有效":"合同注销";
            }
            case "acceptPickup","arrivePickup" -> {
                driverStep(c,r);
                return;
            }
            case "verifyPickup" -> {
                verifyPickup(c,r);
                return;
            }
            case "collect","receive" -> {
                detail=confirmQuantity(c,r);
                next=c.action.equals("collect")?"转移中":"已接收";
            }
            default -> throw new RuleViolation(400,"不支持的单据操作");
        }
        r.put("status",next);
        String label=switch (c.action) {
            case "withdraw" -> "撤回申请";
            case "retain" -> "保留合同";
            default -> next;
        };
        c.event(r,title+" · "+label,detail);
    }
}
