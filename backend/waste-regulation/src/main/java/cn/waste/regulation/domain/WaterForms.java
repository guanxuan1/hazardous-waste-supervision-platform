package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.*;

import static cn.waste.regulation.domain.Dossiers.*;
import static cn.waste.regulation.domain.Values.*;

/** Only these fields can be changed by the enterprise. Decisions and receipts stay server-owned. */
final class WaterForms {
    private WaterForms() {}

    private static final List<String> PROCEDURES = List.of("有环评批复与明确转移水量的", "有环评批复无明确转移水量的",
            "有排污报告的", "属豁免项目的", "属污染防治措施项目的", "临时转运企业");
    private static final Set<String> PROFILE_FILES = Set.of("营业执照","环评批复","排污报告","排污登记情况文件",
            "排污证文件","登记表备案情况文件","验收意见","排污许可证");
    private static final Map<String,String> TEXT_FIELDS = Map.of(
            "filing","creditCode permit permitNo permitExpiry",
            "agreement","reference start expiry destination explanation",
            "annual","parent year waterType explanation",
            "pickup","parent day slot station waterType",
            "quality","reference day year lab linkedPickup",
            "supplement","subject occurredDay measures linkedPickup",
            "closure","");

    static String purpose(Change c, Map<String,Object> row) {
        String value = text(c.fields.get("purpose"));
        if (value.isEmpty() || "其他佐证".equals(value)) return "其他佐证";
        boolean allowed = switch (text(row.get("kind"))) {
            case "filing","change" -> PROFILE_FILES.contains(value);
            case "agreement" -> Set.of("转移合同","超量证明").contains(value);
            case "annual" -> Set.of("已审核申报表","超量证明").contains(value);
            case "quality" -> "检测报告".equals(value);
            default -> false;
        };
        if (allowed) return value;
        return Clearance.purpose(c,row);
    }

    static void requiredFile(Map<String,Object> row, String type) {
        require(history(row,"files").stream().anyMatch(f -> type.equals(f.get("purpose"))),"请上传"+type);
    }

    static void read(Change c, Map<String,Object> r, String kind) {
        if ("agreement".equals(kind) && r.containsKey("returnReason") && !text(r.get("reference")).isEmpty()) {
            require(text(r.get("reference")).equals(text(c.fields.get("reference"))),"拒签重提须沿用原合同号");
        }
        String fields = "change".equals(kind) ? TEXT_FIELDS.get("filing")+" parent" : TEXT_FIELDS.get(kind);
        if (!fields.isEmpty()) for (String key : fields.split(" ")) r.put(key,text(c.fields.get(key)));
        if (("agreement".equals(kind) || "annual".equals(kind)) && c.fields.containsKey("historical"))
            r.put("historical",Boolean.TRUE.equals(c.fields.get("historical")));
        switch (kind) {
            case "filing","change" -> {
                var org=c.get("companies",text(r.get("company")),"name");
                if (org.get("registrationLicense") instanceof Map<?,?> licence && !r.containsKey("registrationImported")) {
                    var material=RegulationPolicy.mapFrom(licence);
                    material.put("task",r.get("id"));
                    history(r,"files").add(material);
                    r.put("registrationImported",true);
                }
                if (text(r.get("creditCode")).isEmpty()) r.put("creditCode",text(org.get("creditCode")));
                if (!text(org.get("address")).isEmpty()) r.put("address",org.get("address"));
                if (!text(org.get("town")).isEmpty()) r.put("street",org.get("town"));
                var procedures = new LinkedHashSet<String>();
                if (c.fields.get("procedures") instanceof List<?> list) for (var item : list) {
                    String value = text(item);
                    require(PROCEDURES.contains(value),"请选择有效的环保手续");
                    procedures.add(value);
                }
                r.put("procedures",new ArrayList<>(procedures));
                var types = quantities(c,"waterTypes","limit");
                r.put("waterTypes",types);
                r.put("waterType",String.join("、",types.stream().map(t -> text(t.get("waterType"))).toList()));
                r.put("limit",sum(types,"limit"));
                if (procedures.contains(PROCEDURES.get(1))) {
                    r.put("dailyLimit",3);
                    r.put("limit",null);
                    types.forEach(t -> t.put("limit",null));
                }
            }
            case "agreement" -> {
                var items = quantities(c,"items","contractAmount");
                r.put("items",items);
                r.put("contractAmount",sum(items,"contractAmount"));
                r.put("waterType",String.join("、",items.stream().map(t -> text(t.get("waterType"))).toList()));
                if (Boolean.TRUE.equals(r.get("historical")) && c.fields.containsKey("signedDay"))
                    r.put("signedDay",text(c.fields.get("signedDay")));
            }
            case "annual","pickup" -> {
                r.put("amount",optionalMass(c.fields.get("amount"),"水量"));
                if ("annual".equals(kind)) WaterPlans.read(c,r);
            }
            case "quality" -> {
                r.put("cma",Boolean.TRUE.equals(c.fields.get("cma")));
                var data = new ArrayList<Map<String,Object>>();
                for (var line : lines(c,"indicators","indicator")) {
                    String value = text(line.get("reading"));
                    String limit = text(line.get("limit"));
                    String label = text(line.get("indicator"));
                    var item = map("indicator",label, "unit",text(line.get("unit")),
                            "reading",value.isEmpty()?null:quantity(value,"检测值",0,100000000),
                            "limit",limit.isEmpty()?null:quantity(limit,"对照值",0,100000000),
                            "remark",text(line.get("remark")));
                    data.add(item);
                }
                r.put("indicators",data);
            }
            case "supplement","closure" -> { /* Text fields only. */ }
            default -> throw new RuleViolation(400,"未知申请类型");
        }
    }

    private static BigDecimal optionalMass(Object v, String label) {
        return text(v).isEmpty() ? null : mass(v,label);
    }

    private static List<Map<String,Object>> lines(Change c, String name, String legacy) {
        var items = new ArrayList<Map<String,Object>>();
        if (c.fields.get(name) instanceof List<?> list) {
            require(list.size()<=200,"明细过多");
            for (var item : list) {
                require(item instanceof Map<?,?>,"明细格式不正确");
                items.add(RegulationPolicy.mapFrom((Map<?,?>)item));
            }
        } else if (!text(c.fields.get(legacy)).isEmpty()) items.add(c.fields);
        return items;
    }

    private static List<Map<String,Object>> quantities(Change c, String name, String key) {
        var items = new ArrayList<Map<String,Object>>();
        var seen = new HashSet<String>();
        for (var line : lines(c,name,"waterType")) {
            String type = mandatory(line.get("waterType"),"废水种类");
            require(seen.add(type),"请合并重复废水种类："+type);
            BigDecimal amount = null;
            if (!text(line.get(key)).isEmpty()) {
                amount = quantity(line.get(key),"水量",0,100000000);
                int scale = "limit".equals(key)?3:4;
                require(amount.signum()>0 && amount.stripTrailingZeros().scale()<=scale,"水量须大于零且最多保留"+scale+"位小数");
            }
            items.add(map("waterType",type,key,amount));
        }
        return items;
    }

    private static BigDecimal sum(List<Map<String,Object>> items,String key) {
        if (items.isEmpty() || items.stream().anyMatch(t -> t.get(key)==null)) return null;
        return items.stream().map(t -> decimal(t.get(key))).reduce(BigDecimal.ZERO,BigDecimal::add);
    }

    static Map<String,Object> approved(Change c, Map<String,Object> row) {
        return c.rows(KEY).stream().filter(p -> Set.of("filing","change").contains(p.get("kind"))
                && "通过审核".equals(p.get("status")) && !Boolean.FALSE.equals(p.get("effective"))
                && row.get("company").equals(p.get("company"))).findFirst().orElse(null);
    }

    static void profile(Change c, Map<String,Object> row) {
        var base = approved(c,row);
        if ("change".equals(row.get("kind"))) {
            require(base!=null && base.get("id").equals(row.get("parent")),"请从当前生效的报备版本发起变更",409);
            mandatory(row.get("note"),"变更内容");
        } else require(base==null,"已有生效档案，请申请信息变更",409);
        var org = c.get("companies",text(row.get("company")),"name");
        String credit = mandatory(row.get("creditCode"),"统一社会信用代码").toUpperCase(Locale.ROOT);
        require(credit.matches("[A-Z0-9]{18}"),"请输入18位统一社会信用代码");
        String registered = text(org.get("creditCode"));
        if (registered.isEmpty() && base!=null) registered=text(base.get("creditCode"));
        require(registered.isEmpty() || registered.equalsIgnoreCase(credit),"信用代码与企业档案不一致");
        row.put("creditCode",credit);
        require(c.rows("companies").stream().noneMatch(v -> !row.get("companyId").equals(v.get("id"))
                && credit.equalsIgnoreCase(text(v.get("creditCode")))), "信用代码已由其他主体登记",409);
        require(c.rows(KEY).stream().noneMatch(v -> !row.get("company").equals(v.get("company"))
                && "通过审核".equals(v.get("status")) && credit.equalsIgnoreCase(text(v.get("creditCode")))),
                "该信用代码已有生效报备",409);
        var types=history(row,"waterTypes");
        require(!types.isEmpty(),"请填写废水明细");
        var p=(List<?>)row.get("procedures");
        require(p!=null && !p.isEmpty(),"请选择环保手续");
        require(PROCEDURES.subList(0,3).stream().filter(p::contains).count()<=1,"前三类环保手续只能选择一项");
        require(!p.contains(PROCEDURES.get(5)) || p.size()==1,"临时转运企业应单独选择");
        requiredFile(row,"营业执照");
        if (p.contains(PROCEDURES.get(0)) || p.contains(PROCEDURES.get(1))) {
            mandatory(row.get("permit"),"环评批复文号");
            requiredFile(row,"环评批复");
        }
        if (p.contains(PROCEDURES.get(0)) || p.contains(PROCEDURES.get(2)))
            require(types.stream().allMatch(t -> t.get("limit")!=null),"请逐项填写批复年水量");
        if (p.contains(PROCEDURES.get(2))) requiredFile(row,"排污报告");
        if (p.contains(PROCEDURES.get(4))) requiredFile(row,"登记表备案情况文件");
        if (p.contains(PROCEDURES.get(3)) || p.contains(PROCEDURES.get(5))) {
            mandatory(row.get("permitNo"),"排污证编号");
            require(validDate(row.get("permitExpiry")).compareTo(TODAY)>=0,"排污证已到期");
            requiredFile(row,"排污登记情况文件");
            requiredFile(row,"排污证文件");
        }
    }

    static void agreement(Change c, Map<String,Object> row) {
        var profile = approved(c,row);
        require(profile!=null,"请先完成企业报备审核");
        var target = WaterRecords.company(c,text(row.get("destination")),"处置单位");
        row.put("destinationId",target.get("id"));
        String start=validDate(row.get("start")), expiry=validDate(row.get("expiry"));
        boolean legacy = Boolean.TRUE.equals(row.get("historical"));
        if (legacy) {
            String day=validDate(row.get("signedDay"));
            require(day.compareTo("2021-06-01")<0 && day.compareTo(start)<=0,"请核对历史合同的签订日和起始日");
        }
        require(start.compareTo(expiry)<=0,"合同开始日期不能晚于到期日期");
        require(legacy || expiry.compareTo(TODAY)>=0,"合同已过期");
        mandatory(row.get("reference"),"合同编号");
        unique(c,row,"reference");
        var limits = new HashMap<String,Object>();
        if (profile.get("waterTypes") instanceof List<?>) {
            for (var type : history(profile,"waterTypes")) limits.put(text(type.get("waterType")),type.get("limit"));
        } else limits.put(text(profile.get("waterType")),profile.get("limit"));
        var items=history(row,"items");
        require(!items.isEmpty(),"请填写合同签订明细");
        var amounts=new TreeMap<String,BigDecimal>();
        boolean exceeds=false;
        for (var item : items) {
            String type=text(item.get("waterType"));
            require(limits.containsKey(type),"合同废水类别未列入已批资料："+type);
            BigDecimal amount=decimal(mandatory(item.get("contractAmount"),"签订量"));
            amounts.put(type,amount.stripTrailingZeros());
            Object limit=limits.get(type);
            item.put("limit",limit);
            exceeds |= limit!=null && amount.compareTo(decimal(limit))>0;
        }
        row.put("limit",sum(items,"limit"));
        row.put("profileId",profile.get("id"));
        row.put("profileVersion",profile.getOrDefault("profileVersion",1));
        row.put("exceeds",exceeds);
        if (exceeds) {
            mandatory(row.get("explanation"),"超量说明");
            requiredFile(row,"超量证明");
        }
        requiredFile(row,"转移合同");
        for (var other : c.rows(KEY)) {
            if (other==row || !"agreement".equals(other.get("kind")) || "合同注销".equals(other.get("status"))
                    || !row.get("company").equals(other.get("company")) || !start.equals(other.get("start"))
                    || !expiry.equals(other.get("expiry")) || !row.get("destination").equals(other.get("destination"))) continue;
            var previous = new TreeMap<String,BigDecimal>();
            for (var item : history(other,"items"))
                if (item.get("contractAmount")!=null) previous.put(text(item.get("waterType")),decimal(item.get("contractAmount")).stripTrailingZeros());
            require(!amounts.equals(previous),"该企业、处理中心、期限及签订明细已有相同合同",409);
        }
    }

    /** Check the actual company's active sites, including registrations with only one declared address. */
    static void checkStation(Change c, Map<String,Object> row) {
        var sites = c.rows("sites").stream().filter(s -> row.get("company").equals(s.get("company"))).toList();
        var available = sites.stream().filter(s -> "正常".equals(s.get("status"))).toList();
        String selected = text(row.getOrDefault("stationId",row.get("station")));
        if (sites.isEmpty()) {
            var org = c.get("companies",text(row.get("company")),"name");
            String address = mandatory(org.get("address"),"收运站点");
            require(selected.isEmpty() || address.equals(selected),"收运地点与登记地址不符");
            row.put("station",address);
            row.remove("stationId");
        } else {
            var matches=available.stream().filter(s -> selected.isEmpty() || selected.equals(s.get("id"))
                    || selected.equals(s.get("name"))).toList();
            require(matches.size()==1,"请从本企业有效收运站点中选择一个站点");
            row.put("stationId",matches.getFirst().get("id"));
            row.put("station",matches.getFirst().get("name"));
        }
        checkSlot(text(row.get("slot")));
    }

    static void checkSlot(String slot) {
        if (Set.of("上午","下午","全天").contains(slot)) return; // Historical reservations.
        require(slot.matches("([01][0-9]|2[0-3]):[0-5][0-9][–-]([01][0-9]|2[0-3]):[0-5][0-9]")
                && slot.substring(0,5).compareTo(slot.substring(6))<0,"请核对时段的起止时间");
    }

    static void quality(Change c, Map<String,Object> row) {
        mandatory(row.get("reference"),"检测报告编号");
        mandatory(row.get("lab"),"检测机构");
        String date = validDate(row.get("day"));
        require(date.compareTo(TODAY)<=0 && date.startsWith(mandatory(row.get("year"),"年度")+"-"),"请核对检测日期和报告年度");
        var measurements=history(row,"indicators");
        Set<String> names = new HashSet<>();
        int count=0;
        for (var item : measurements) {
            String name=mandatory(item.get("indicator"),"指标名称");
            require(names.add(name),"检测指标重复："+name);
            if (item.get("reading")!=null) {
                mandatory(item.get("unit"),name+"单位");
                count++;
            }
        }
        require(count>0,"请至少登记一项实测指标");
        require(Boolean.TRUE.equals(row.get("cma")),"请确认报告含 CMA 章");
        requiredFile(row,"检测报告");
        unique(c,row,"company","reference");
    }
}
