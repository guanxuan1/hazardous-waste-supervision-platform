package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import static cn.waste.regulation.domain.Values.*;

/** Source declarations and batch movements, including cross-batch load constraints. */
public final class BatchWorkflow {
    private static final Pattern DATE_PREFIX = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}");

    private record Step(Set<String> from, String to, String label, String... roles) {
        void check(Change c, Map<String, Object> batch) {
            c.allow(roles);
            require(from.isEmpty() || from.contains(text(batch.get("status"))), "当前状态不能执行此操作", 409);
        }
    }

    private static final Map<String, Step> STEPS = Map.ofEntries(
        Map.entry("approve", new Step(Set.of("待审批"), "已批准", "审批通过", "审批员")),
        Map.entry("reject", new Step(Set.of("待审批"), "已退回", "审批退回", "审批员")),
        Map.entry("resubmit", new Step(Set.of("已退回"), "待审批", "重新申报", "企业经办人")),
        Map.entry("book", new Step(Set.of("已批准"), "待派车", "收运预约", "企业经办人", "调度员")),
        Map.entry("assign", new Step(Set.of("待派车"), "已派车", "派车", "调度员")),
        Map.entry("reassign", new Step(Set.of("已派车"), "已派车", "改派", "调度员")),
        Map.entry("setRoute", new Step(Set.of("待派车", "已派车"), null, "选择路线", "调度员")),
        Map.entry("handover", new Step(Set.of("已派车"), "在途", "现场交接", "驾驶员")),
        Map.entry("receive", new Step(Set.of("在途"), "已签收", "末端签收", "处置员")),
        Map.entry("dispose", new Step(Set.of("已签收"), "已处置", "完成处置", "处置员")),
        Map.entry("correct", new Step(Set.of("已签收", "已处置"), "已签收", "更正签收", "处置员")),
        Map.entry("link", new Step(Set.of(), null, "关联联单", "企业经办人", "调度员", "处置员")),
        Map.entry("upload", new Step(Set.of(), null, "上传凭证", "企业经办人", "驾驶员", "处置员", "核查员", "调度员"))
    );

    private BatchWorkflow() {}

    public static void apply(Change c, Map<String, Object> row) {
        if ("save".equals(c.action)) {
            require(row == null && c.id.isEmpty(), "已有业务记录请使用对应的办理功能");
            c.allow("企业经办人");
            var created = c.add("batches", map(
                "status", "待审批", "events", new ArrayList<>(), "files", new ArrayList<>(),
                "manifest", "", "destination", "", "slot", "", "plate", "", "driver", "",
                "handover", null, "received", null, "disposed", null, "method", "", "receipt", ""));
            c.event(created, "产废申报", withNote(declaration(c, created), c.note));
            return;
        }
        if ("assignMany".equals(c.action)) {
            DispatchPlan.apply(c);
            return;
        }
        if ("driverNode".equals(c.action)) {
            FieldWork.driver(c, row);
            return;
        }
        Step step = STEPS.get(c.action);
        require(row != null && step != null, "不支持该操作");
        step.check(c, row);
        String detail = switch (c.action) {
            case "approve" -> "";
            case "reject" -> {
                mandatory(c.note, "退回原因");
                yield "";
            }
            case "resubmit" -> declaration(c, row);
            case "book" -> book(c, row);
            case "assign" -> assign(c, row, c.fields);
            case "setRoute" -> DispatchPlan.select(row, c.fields.get("metric"));
            case "reassign" -> {
                String previous = text(row.get("plate"));
                mandatory(c.note, "改派原因");
                require(!previous.equals(text(c.fields.get("plate"))), "请选择其他车辆");
                yield previous + " → " + assign(c, row, c.fields);
            }
            case "handover" -> handover(c, row);
            case "receive", "correct" -> receive(c, row);
            case "dispose" -> dispose(c, row);
            case "link" -> link(c, row);
            case "upload" -> c.upload(row);
            default -> throw new IllegalStateException("未配置批次处理逻辑");
        };
        if (Set.of("handover","receive","correct").contains(c.action)) {
            String source = text(c.fields.get("weightSource"));
            if (source.isEmpty()) source="未登记";
            require(Set.of("过磅单","联单","未登记").contains(source),"请选择计量来源");
            row.put("handover".equals(c.action)?"handoverSource":"receiveSource",source);
            detail+=" · 来源 "+source;
        }
        if (step.to() != null) {
            row.put("status", step.to());
        }
        c.event(row, step.label(), withNote(detail, c.note));
    }

    private static String withNote(String detail, String note) {
        if (detail.isEmpty()) {
            return note;
        }
        return note.isEmpty() ? detail : detail + " · " + note;
    }

    private static String declaration(Change c, Map<String, Object> batch) {
        var inputs = new HashMap<>(batch);
        inputs.putAll(c.fields);
        String company = mandatory(inputs.get("company"), "产废企业");
        var org = c.get("companies", company, "name");
        require("产废企业".equals(org.get("type")) && "正常".equals(org.get("status")), "请选择正常的产废企业");
        String name = mandatory(inputs.get("site"), "产废点");
        var site = c.rows("sites").stream()
            .filter(r -> company.equals(r.get("company")) && name.equals(r.get("name")))
            .findFirst().orElse(null);
        require(site != null && "正常".equals(site.get("status")), "请核对产废点与企业的关联及启用状态");
        String code = text(inputs.get("code"));
        if (code.isEmpty()) {
            code = mandatory(site.get("code"), "废物代码");
        }
        require(code.equals(site.get("code")), "废物代码与产废点不符");
        var waste = c.get("wastes", code, "code");
        require("启用".equals(waste.get("status")), "废物代码已停用");
        BigDecimal amount = mass(inputs.get("amount"), "申报量");
        String manifest = text(inputs.get("manifest"));
        c.unique("manifest", manifest);
        String storage = text(inputs.get("storage"));
        // Only copy validated business fields. Client-supplied status, evidence and events are never trusted.
        if (!manifest.equals(text(batch.get("manifest")))) {
            batch.remove("manifestStatus");
            batch.remove("manifestWeight");
        }
        batch.putAll(map("company", company, "zone", org.get("zone"), "site", name,
            "storage", storage.isEmpty() ? site.get("storage") : storage, "code", code,
            "waste", waste.get("name"), "name", waste.get("name"), "amount", amount, "manifest", manifest));
        return withNote(company + " · " + name + " · " + measure(amount) + " 吨", manifest);
    }

    private static String book(Change c, Map<String, Object> batch) {
        String destination = mandatory(c.fields.get("destination"), "处置单位");
        var org = c.get("companies", destination, "name");
        require("处置单位".equals(org.get("type")) && "正常".equals(org.get("status")), "请选择正常的处置单位");
        String slot = mandatory(c.fields.get("slot"), "预约时段");
        if (DATE_PREFIX.matcher(slot).find()) {
            require(validDate(slot.substring(0, 10)).compareTo(TODAY) >= 0, "预约日期不能早于样本日");
        }
        if(!text(c.fields.get("packages")).isEmpty()) {
            var n=quantity(c.fields.get("packages"),"包装件数",1,1000000);
            require(n.stripTrailingZeros().scale()<=0,"包装件数须为整数");
            batch.put("packages",n.intValueExact());
        }
        if(!text(c.fields.get("volume")).isEmpty()) batch.put("volume",mass(c.fields.get("volume"),"预计体积"));
        batch.put("slot", slot);
        batch.put("destination", destination);
        return slot + " · " + destination;
    }

    static String assign(Change c, Map<String, Object> batch, Map<?, ?> fields) {
        String plate = mandatory(fields.get("plate"), "车牌号");
        String driver = mandatory(fields.get("driver"), "驾驶员");
        vehicle(c, batch, plate, decimal(batch.get("amount")), driver);
        batch.put("plate", plate);
        batch.put("driver", driver);
        batch.remove("driverNode");
        return plate + " · " + driver;
    }

    private static String handover(Change c, Map<String, Object> batch) {
        BigDecimal amount = mass(c.fields.get("handover"), "交接量");
        String plate = text(batch.get("plate"));
        vehicle(c, batch, plate, amount, text(batch.get("driver")));
        batch.put("handover", amount);
        return measure(amount) + " 吨 · " + plate;
    }

    private static void vehicle(Change c, Map<String, Object> batch, String plate, BigDecimal amount, String driver) {
        var vehicle = c.get("vehicles", plate, "plate");
        require("在线".equals(vehicle.get("status")), "车辆不在线");
        String slot = text(batch.get("slot"));
        String booked = DATE_PREFIX.matcher(slot).find() ? slot.substring(0, 10) : TODAY;
        String day = booked.compareTo(TODAY) > 0 ? booked : TODAY;
        require(text(vehicle.get("expiry")).compareTo(day) >= 0, "请核对车辆资质有效期");
        require(splitCodes(text(vehicle.get("codes"))).contains(text(batch.get("code"))), "车辆不适配当前废物代码");
        require(driver.equals(vehicle.get("driver")), "驾驶员与车辆档案不一致");
        c.rows("people").stream()
            .filter(p -> "驾驶员".equals(p.get("role")) && driver.equals(p.get("name")))
            .findFirst().ifPresent(p -> {
                String expires = text(p.get("expiry"));
                require(!"停用".equals(p.get("status")) && (expires.isEmpty() || expires.compareTo(day) >= 0),
                        "驾驶员资质失效");
            });
        // An assigned batch reserves its declared weight until its own handover has been recorded.
        String start=text(vehicle.get("availableFrom")), end=text(vehicle.get("availableTo"));
        if(!start.isEmpty()) {
            var times=Pattern.compile("([0-9]{2}:[0-9]{2}).([0-9]{2}:[0-9]{2})").matcher(slot);
            require(times.find() && times.group(1).compareTo(start)>=0 && times.group(2).compareTo(end)<=0
                    && times.group(2).compareTo(times.group(1))>0,"预约时段超出车辆可用时段");
        }
        BigDecimal volume=decimal(batch.getOrDefault("volume",0));
        BigDecimal load = amount;
        for (var other : c.rows("batches")) {
            if (Objects.equals(other.get("id"), batch.get("id")) || !plate.equals(other.get("plate"))) {
                continue;
            }
            boolean inTransit = "在途".equals(other.get("status"));
            if (!inTransit && !"已派车".equals(other.get("status"))) {
                continue;
            }
            require(!inTransit || "handover".equals(c.action), "车辆在途，暂不可新增任务", 409);
            require(Objects.equals(batch.get("code"), other.get("code"))
                    && Objects.equals(batch.get("destination"), other.get("destination"))
                    && Objects.equals(batch.get("slot"), other.get("slot")),
                    "同一车次的废物代码、去向和预约时段须一致", 409);
            volume=volume.add(decimal(other.getOrDefault("volume",0)));
            load = load.add(decimal(other.get("handover") == null ? other.get("amount") : other.get("handover")));
        }
        require(load.compareTo(decimal(vehicle.get("capacity"))) <= 0, "总装载量超过车辆核载");
        if(volume.signum()>0) {
            require(!text(vehicle.get("volume")).isEmpty(),"请补充车辆容积");
            require(volume.compareTo(decimal(vehicle.get("volume")))<=0,"总体积超过车辆容积");
        }
    }

    private static String receive(Change c, Map<String, Object> batch) {
        BigDecimal amount = mass(c.fields.get("received"), "签收量");
        var vehicle = c.get("vehicles", text(batch.get("plate")), "plate");
        require(amount.compareTo(decimal(vehicle.get("capacity"))) <= 0, "签收量超过车辆核载");
        boolean corrected = "correct".equals(c.action);
        String detail = corrected ? correct(c, batch, amount) : measure(amount) + " 吨 · " + batch.get("destination");
        batch.put("received", amount);
        AlertWorkflow.compare(c, batch, corrected);
        return detail;
    }

    private static String correct(Change c, Map<String, Object> batch, BigDecimal amount) {
        mandatory(c.note, "更正原因");
        BigDecimal old = decimal(batch.get("received"));
        require(amount.compareTo(old) != 0, "签收量没有变化");
        String detail = "原签收 " + measure(old) + " 吨，现签收 " + measure(amount) + " 吨";
        String receipt = text(batch.get("receipt"));
        if (!receipt.isEmpty()) {
            detail += " · 原回执 " + receipt + " 作废（" + batch.get("method") + " "
                    + measure(batch.get("disposed")) + " 吨）";
            var invalid = new ArrayList<String>();
            if (batch.get("invalidReceipts") instanceof List<?> prior) {
                prior.forEach(item -> invalid.add(text(item)));
            }
            invalid.add(receipt);
            batch.put("invalidReceipts", invalid);
        }
        batch.putAll(map("receipt", "", "disposed", null, "method", ""));
        return detail;
    }

    private static String dispose(Change c, Map<String, Object> batch) {
        BigDecimal amount = mass(c.fields.get("disposed"), "处置量");
        require(amount.compareTo(decimal(batch.get("received"))) == 0, "本次须全量处置，请核对签收量");
        String receipt = mandatory(c.fields.get("receipt"), "处置回执号");
        c.unique("receipt", receipt);
        boolean retired = c.rows("batches").stream()
            .anyMatch(r -> r.get("invalidReceipts") instanceof List<?> receipts && receipts.contains(receipt));
        require(!retired, "原处置回执已失效，请填写换发的回执号");
        String method = mandatory(c.fields.get("method"), "处置方式");
        batch.putAll(map("disposed", amount, "receipt", receipt, "method", method));
        return method + " · " + measure(amount) + " 吨 · " + receipt;
    }

    private static String link(Change c, Map<String, Object> batch) {
        String manifest = mandatory(c.fields.get("manifest"), "联单号");
        c.unique("manifest", manifest);
        String previous = text(batch.get("manifest"));
        String status=text(c.fields.get("manifestStatus"));
        if(status.isEmpty()) status="已登记";
        require(Set.of("已登记","办理中","已确认","已退回","已办结").contains(status),"请选择外部联单状态");
        String weight=text(c.fields.get("manifestWeight"));
        BigDecimal value=weight.isEmpty()?null:mass(weight,"联单重量");
        require(!previous.equals(manifest) || !status.equals(batch.get("manifestStatus"))
                || !text(value).equals(text(batch.get("manifestWeight"))),"联单信息未变化");
        batch.put("manifest", manifest);
        batch.put("manifestStatus",status);
        batch.put("manifestWeight",value);
        return (previous.isEmpty()||previous.equals(manifest)?manifest:previous+" → "+manifest)
                +" · "+status+(value==null?"":" · "+measure(value)+" 吨");
    }
}
