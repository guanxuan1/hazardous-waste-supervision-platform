package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.Dossiers.*;

final class WaterRecords {
    private static final Set<String> APPLICATIONS=Set.of("filing","change","agreement","annual","pickup","quality","supplement","closure");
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
                "policy","permitCheck","determinationBasis","determinedBy","determinedAt","resumeStatus",
                "authorized","authorizationAt","authorizedBy","authorizationData","stationId"));
        WaterForms.read(c,row,kind);
        if (kind.equals("agreement")) {
            if (text(row.get("reference")).isEmpty()) row.put("reference","HT-"+row.get("id"));
            WaterPapers.selectTemplate(c,row);
        }
        if (kind.equals("annual") || kind.equals("pickup")) {
            row.keySet().removeAll(Set.of("destination","limit","items","planLineId","planAmount","overContract","contractAmount","expiry","start","agreementId"));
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
    static void link(Change c, Map<String,Object> row, String kind, boolean complete) {
        boolean pickup="pickup".equals(kind);
        var parent=c.get(KEY,mandatory(row.get("parent"),"关联单据"));
        require((pickup?"annual":"agreement").equals(parent.get("kind"))
                && (pickup?"通过审核":"合同有效").equals(parent.get("status"))
                && row.get("company").equals(parent.get("company")),"关联单据与申请主体或状态不符");
        var agreement=pickup?c.get(KEY,text(parent.get("parent"))):parent;
        String start=text(agreement.get("start")), expiry=text(agreement.get("expiry"));
        // Closing a contract blocks new orders. Already submitted tasks must still be able to finish.
        boolean released=pickup && Set.of("处理中心确认","待确认时段","待调度","待转移","转移中").contains(text(row.get("status")))
                && "注销待确认".equals(agreement.get("status"));
        require("agreement".equals(agreement.get("kind")) && row.get("company").equals(agreement.get("company"))
                && ("合同有效".equals(agreement.get("status")) || released) && expiry.compareTo(TODAY)>=0,"合同已失效");
        String destination=text(agreement.get("destination"));
        var target=company(c,destination,"处置单位");
        require(destination.equals(parent.get("destination")),"请核对合同对应的处理中心");
        row.putAll(map("destination",destination,"destinationId",target.get("id"),"expiry",expiry,
                "start", start,"agreementId",agreement.get("id")));
        for (String key:List.of("profileId","profileVersion")) if (agreement.containsKey(key)) row.put(key,agreement.get(key));
        if (pickup) WaterPlans.pickup(row,parent,agreement);
        else WaterPlans.annual(c,row,agreement,complete);
        if (!complete) return;
        if (pickup) {
            var day=validDate(row.get("day"));
            require(day.startsWith(parent.get("year")+"-") && day.compareTo(start)>=0 && day.compareTo(expiry)<=0,
                    "预约日期应在计划年度及合同有效期内");
            mandatory(row.get("slot"),"预约时段");
            if ("requestCheck".equals(c.action) || row.containsKey("workflowVersion")
                    && Set.of("submit","verifyPermit","approve","reply","confirmSlot","dispatchPickup").contains(c.action))
                WaterForms.checkStation(c,row);
            mass(row.get("amount"),"预约水量");
        } else {
            String year=mandatory(row.get("year"),"计划年度");
            require(year.matches("[1-9][0-9]{3}"),"请填写四位年度");
            require((year+"-12-31").compareTo(start)>=0 && (year+"-01-01").compareTo(expiry)<=0,"计划年度超出合同期限");
            mass(row.get("amount"),"计划转移量");
            if (Boolean.TRUE.equals(row.get("historical"))) WaterForms.requiredFile(row,"已审核申报表");
        }
    }

    private static void check(Change c, Map<String,Object> row, String kind) {
        company(c,text(row.get("company")),"产废企业");
        switch (kind) {
            case "filing","change" -> WaterForms.profile(c,row);
            case "agreement" -> WaterForms.agreement(c,row);
            case "quality" -> {
                WaterForms.quality(c,row);
                if ("submit".equals(c.action)) WaterMatters.inspect(c,row);
            }
            case "supplement","closure" -> WaterMatters.check(c,row,kind);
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
        if (pickup && WaterMetering.active(row) && "现场影像".equals(c.fields.get("purpose")))
            require("驾驶员".equals(c.role) && c.actor.name().equals(row.get("driver")),"仅获派驾驶员可补传现场影像",403);
        if (pickup && "处置凭证".equals(c.fields.get("purpose")) && row.containsKey("receiveId")) {
            WaterTrips.issueReceipt(c,row);
        } else c.event(row,"上传佐证",c.upload(row));
    }

    private static Map<String,Object> approvalBasis(Map<String,Object> row) {
        var data = new LinkedHashMap<String,Object>();
        for (String key:List.of("parent","agreementId","destinationId","waterType","stationId","station","day","slot","amount")) {
            data.put(key,text(row.get(key)));
        }
        return data;
    }

    // Only source data covered by the enterprise's authorization may be submitted by the system.
    static void submitAuthorized(Change c,Map<String,Object> row) {
        if (!"草稿".equals(row.get("status")) || !Boolean.TRUE.equals(row.get("authorized"))
                || !approvalBasis(row).equals(row.get("authorizationData"))) return;
        check(c,row,"pickup");
        if (!approvalBasis(row).equals(row.get("authorizationData"))) return;
        Clearance.requireReady(c.snapshot(),row);
        WaterPlans.requireAvailable(c,row);
        WaterInbox.submitted(c,row,"处理中心确认");
        row.put("status","处理中心确认");
        c.event(row,"授权提交收运申请","核查通过，沿用企业授权的申请内容","系统");
    }

    static void checkDate(Change c,Map<String,Object> r) {
        String day=validDate(r.get("workDay"));
        WaterMaterials.requirePermit(c,r,day);
        var plan=c.get(KEY,text(r.get("parent")));
        require(day.startsWith(plan.get("year")+"-") && day.compareTo(text(r.get("start")))>=0
                && day.compareTo(text(r.get("expiry")))<=0,"作业日期须在计划年度及合同有效期内");
        require(r.get("permitCheck") instanceof Map<?,?> p && day.compareTo(text(p.get("expiry")))<=0,
                "接收资质未覆盖作业日期",409);
    }

    private static String accept(Change c,Map<String,Object> r) {
        link(c,r,"pickup",true);
        Clearance.requireReady(c.snapshot(),r);
        checkDate(c,r);
        r.putIfAbsent("admittedAt",c.now);
        r.putIfAbsent("manifestNo",r.get("id"));
        if (!r.containsKey("paperNo")) WaterPapers.issue(c,r,"pickup");
        return "待调度";
    }

    private static String reply(Change c, Map<String,Object> r) {
        c.allow(CENTER);
        require("pickup".equals(r.get("kind")) && "处理中心确认".equals(r.get("status")),"当前不能受理收运",409);
        boolean propose="reply".equals(c.action);
        String day=validDate(propose?c.fields.get("workDay"):r.get("day"));
        String slot=mandatory(propose?c.fields.get("workSlot"):r.get("slot"),"作业时段");
        WaterForms.checkSlot(slot);
        r.putAll(map("workDay",day,"workSlot",slot,"repliedAt",c.now));
        r.putIfAbsent("replyDay",TODAY);
        checkDate(c,r);
        if (day.equals(r.get("day")) && slot.replace('-','–').equals(text(r.get("slot")).replace('-','–'))) return accept(c,r);
        return "待确认时段";
    }

    static boolean verifyBeforePhoto(Map<String,Object> r) {
        return Set.of("2","3").contains(text(r.get("pickupFlowVersion")));
    }

    static void requireSiteCheck(Map<String,Object> r) {
        if (WaterMetering.active(r) && r.containsKey("arrivedAt") && !Boolean.TRUE.equals(r.get("waitingForStop"))
                && Set.of("已到达","已核验").contains(text(r.get("pickupStage")))) return;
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

    private static Measurement measurement(Change c, Map<String,Object> r) {
        boolean confirmed=verifyBeforePhoto(r) && "collect".equals(c.action);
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
        } else if (WaterMetering.net(fields)) {
            fields=map("actualType",r.get("waterType"),"actualDay",TODAY,
                    "actual",fields.get("actual"),"sourceLabel",WaterMetering.NET_SOURCE);
        }
        String day=validDate(fields.get("actualDay"));
        require(fields.get("actualType") instanceof String,"请选择实际废水类别");
        String type=mandatory(fields.get("actualType"),"实际废水类别");
        require(type.equals(r.get("waterType")),"实际废水类别与联单不符，请暂停交接并核查",409);
        String earliest=text(r.getOrDefault("workDay",r.get("day")));
        require(day.compareTo(TODAY)<=0 && day.compareTo(earliest)>=0,
                "收水日期不应早于作业日期或晚于业务日");
        require(day.startsWith(text(r.get("day")).substring(0,4)) && day.compareTo(text(r.get("expiry")))<=0,
                "收水日期超出计划年度或合同期限");
        require(day.compareTo(text(((Map<?,?>)r.get("permitCheck")).get("expiry")))<=0,"收水日期超出接收资质期限");
        return new Measurement(day,type,mass(fields.get("actual"),"确认水量"),mandatory(fields.get("sourceLabel"),"计量依据"));
    }

    private static void verifyPickup(Change c, Map<String,Object> r) {
        c.allow("驾驶员");
        require("pickup".equals(r.get("kind")) && "待转移".equals(r.get("status")) && verifyBeforePhoto(r)
                && "已到达".equals(r.get("pickupStage")),"仅可在确认到达后核验一次类别与水量",409);
        link(c,r,"pickup",true);
        Clearance.requireReady(c.snapshot(),r);
        var m=measurement(c,r);
        WaterMetering.measured(c,r,m.amount(),m.source());
        var difference=m.amount().subtract(decimal(r.get("amount")));
        if (difference.signum()!=0 && r.containsKey("tripNo") && (!WaterMetering.net(c.fields) || !c.note.isEmpty()))
            r.put("differenceReason",mandatory(c.note,"现场偏差原因"));
        r.put("siteDifference",difference);
        r.putAll(map("pickupStage","已核验","verifiedDay",m.day(),"verifiedType",m.type(),"verifiedAmount",m.amount(),
                "verifiedSource",m.source(),"verifiedAt",c.now,"verifiedBy",c.account));
        c.event(r,WaterMetering.active(r)?"登记实测量":"核验类别与水量",m.detail(c.note));
    }

    private static String collect(Change c, Map<String,Object> r) {
        c.allow("驾驶员");
        require("pickup".equals(r.get("kind")) && "待转移".equals(r.get("status")),"请按顺序确认转移");
        WaterMetering.requireMeasured(c,r);
        requireSiteCheck(r);
        link(c,r,"pickup",true);
        Clearance.handover(c,r);
        if (r.containsKey("tripNo")) require(r.containsKey("handoverAt"),"请企业经办人先提交核量意见",409);
        var m=measurement(c,r);
        if (!verifyBeforePhoto(r) && WaterMetering.net(c.fields)) WaterMetering.measured(c,r,m.amount(),m.source());
        WaterPapers.revision(r);
        r.putAll(map("collectType",m.type(),"collectDay",m.day(),"collected",m.amount(),"collectBy",c.account,
                "collectSource",m.source(),"driverSignedAt",c.now,"billingAmount",m.amount(),
                "siteDifference",m.amount().subtract(decimal(r.get("amount")))));
        if (r.containsKey("pickupStage")) r.put("pickupStage","已收水");
        WaterTrips.finishStop(c,r);
        return m.detail(c.note);
    }

    static void apply(Change c, Map<String,Object> r, String kind, String title) {
        if ("closure".equals(kind) && !Set.of("approve","reject").contains(c.action)) WaterMatters.owner(c);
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
            case "retryWaterFiling" -> { WaterPapers.retry(c,r); return; }
            case "confirmHandover","disputeHandover" -> { WaterPapers.handover(c,r); return; }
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
                if (Boolean.TRUE.equals(c.fields.get("authorized"))) {
                    r.putAll(map("authorized",true,"authorizationAt",c.now,"authorizedBy",c.account,
                            "authorizationData",approvalBasis(r)));
                }
                c.event(r,"发起核查",c.note);
                return;
            }
            case "returnPickup" -> {
                c.allow(REVIEW);
                boolean pending = RegulationPolicy.HOLD.equals(status) && "草稿".equals(r.get("resumeStatus"));
                require(pickup && r.containsKey("requestedAt") && (pending
                        || "草稿".equals(status) && !Clearance.permitted(r)), "仅可退回正在核查的收运申请",409);
                String reason = mandatory(c.note,"退回补正原因");
                r.put("returnReason",reason);
                r.keySet().removeAll(Set.of("requestedAt","resumeStatus","authorized","authorizationAt",
                        "authorizedBy","authorizationData","permitCheck","policy"));
                if ("已判定".equals(r.get("certainty"))) r.put("certainty","申请核定");
                next="退回修改";
            }
            case "submit" -> {
                c.allow(ENTERPRISE);
                require(status.equals("草稿"),"请先保存草稿");
                check(c,r,kind);
                if (pickup) {
                    Clearance.requireReady(c.snapshot(),r);
                    WaterPlans.requireAvailable(c,r);
                }
                next=waiting;
                WaterInbox.submitted(c,r,waiting);
            }
            case "approve","reject" -> {
                c.allow(contract||pickup?CENTER:REVIEW);
                require(status.equals(waiting),"当前不在确认阶段");
                if (c.action.equals("reject")) {
                    r.put("returnItems",text(c.fields.get("returnItems")));
                    r.put("returnReason",mandatory(c.note,"退回原因"));
                    next=pickup?"已拒收":"退回修改";
                } else if (pickup) {
                    next=reply(c,r);
                } else {
                    if (contract) {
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
                    if (contract || "annual".equals(kind)) WaterPapers.issue(c,r,kind);
                    if (Set.of("supplement","closure").contains(kind))
                        r.putAll(map("filingReceipt","HZ-"+c.id,"filedAt",c.now));
                    next=switch(kind) {
                        case "agreement" -> text(r.get("expiry")).compareTo(TODAY)<0?"合同已到期":"合同有效";
                        case "quality" -> "已备案";
                        case "supplement" -> "已办结";
                        case "closure" -> "已注销";
                        default -> "通过审核";
                    };
                }
            }
            case "withdraw" -> {
                c.allow(ENTERPRISE);
                require(status.equals(waiting) || (pickup && ("待确认时段".equals(status) || RegulationPolicy.HOLD.equals(status)
                        || ("草稿".equals(status) && RegulationPolicy.determined(r)))),"当前阶段不能撤回",409);
                r.keySet().removeAll(Set.of("policy","permitCheck","determinationBasis","determinedAt","determinedBy",
                        "requestedAt","workDay","workSlot","repliedAt","replyDay","dueDay","transferDueDay","readyAt","resumeStatus",
                        "authorized","authorizationAt","authorizedBy","authorizationData"));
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
                next=reply(c,r);
                detail=r.get("workDay")+" "+r.get("workSlot")+" "+c.note;
            }
            case "confirmSlot","declineSlot" -> {
                c.allow(ENTERPRISE);
                require(pickup && "待确认时段".equals(status),"当前没有待确认时段",409);
                detail=r.get("workDay")+" "+r.get("workSlot")+" "+c.note;
                if ("confirmSlot".equals(c.action)) next=accept(c,r);
                else {
                    r.keySet().removeAll(Set.of("workDay","workSlot","repliedAt"));
                    next="处理中心确认";
                }
            }
            case "dispatchPickup" -> {
                require(pickup && "待调度".equals(status),"仅可派发已受理的收运联单",409);
                link(c,r,"pickup",true);
                checkDate(c,r);
                WaterTrips.assign(c,r);
                next="待转移";
                detail=r.get("tripNo")+" · "+r.get("plate")+" · "+r.get("driver");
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
                    var pending=WaterPlans.pendingPickups(c.rows(KEY),c.id);
                    require(pending.isEmpty(),"仍有 "+pending.size()+" 笔待结收运任务："+String.join("、",pending),409);
                }
                next=c.action.equals("retain")?"合同有效":"合同注销";
            }
            case "acceptPickup","arrivePickup" -> {
                WaterTrips.driverStep(c,r);
                return;
            }
            case "verifyPickup" -> {
                verifyPickup(c,r);
                return;
            }
            case "collect" -> {
                detail=collect(c,r);
                next="转移中";
            }
            case "receive" -> { WaterTrips.receive(c,r); return; }
            default -> throw new RuleViolation(400,"不支持的单据操作");
        }
        r.put("status",next);
        String label=switch (c.action) {
            case "withdraw" -> "撤回申请";
            case "dispatchPickup" -> "确认派车";
            case "reply" -> "回复作业时间";
            case "confirmSlot" -> "确认时段";
            case "declineSlot" -> "继续协商";
            case "retain" -> "保留合同";
            default -> next;
        };
        c.event(r,title+" · "+label,detail);
    }
}
