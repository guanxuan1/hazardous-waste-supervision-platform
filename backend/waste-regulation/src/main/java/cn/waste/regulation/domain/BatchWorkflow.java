package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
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
        Map.entry("rebook", new Step(Set.of("待派车"), "待派车", "调整预约", "企业经办人", "调度员")),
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
            String description = declaration(c,created);
            RegulationPolicy.declare(c,created,text(c.get("wastes",text(created.get("code")),"code").get("objectClass")));
            c.event(created,"产废申报",withNote(description,c.note));
            BatchIndex.issue(c.snapshot(), created);
            return;
        }
        if ("assignMany".equals(c.action) || "adoptPlan".equals(c.action)) {
            DispatchPlan.apply(c);
            return;
        }
        if ("driverNode".equals(c.action)) {
            FieldWork.driver(c, row);
            return;
        }
        if ("collect".equals(c.action)) {
            require(row != null, "请指定批次");
            TraceInput.collect(c, row);
            return;
        }
        Step step = STEPS.get(c.action);
        require(row != null && step != null, "不支持该操作");
        step.check(c, row);
        if (Set.of("approve","book","rebook").contains(c.action))
            require(RegulationPolicy.determined(row),"请先完成属性判定",409);
        String detail = switch (c.action) {
            case "approve" -> "";
            case "reject" -> {
                mandatory(c.note, "退回原因");
                yield "";
            }
            case "resubmit" -> {
                Object previousCompany = row.get("company"), previousCode = row.get("code");
                String result = declaration(c, row);
                row.remove("demoBooking");
                BatchIndex.reviseDraft(c, row, previousCompany, previousCode);
                yield result;
            }
            case "book" -> {
                row.remove("demoBooking");
                yield book(c, row, c.fields);
            }
            case "rebook" -> {
                mandatory(c.note, "改约原因");
                String previous = bookingInfo(row);
                if (!text(row.get("slot")).split(" ", 2)[0].equals(text(c.fields.get("slot")).split(" ", 2)[0]))
                    row.remove("weeklyPlanId");
                row.remove("packages");
                row.remove("volume");
                String current = book(c, row, c.fields);
                require(!previous.equals(current), "预约内容未变化");
                yield previous + " → " + current;
            }
            case "assign" -> assign(c, row, c.fields);
            case "setRoute" -> {
                String label = DispatchPlan.select(row, c.fields.get("metric"));
                if ("已派车".equals(row.get("status"))) {
                    require(DispatchTrip.open(c.rows("batches"),text(row.get("plate"))).stream()
                            .noneMatch(DispatchTrip::started), "车次已到达或在途，不能调整路线", 409);
                    DispatchPlan.route(c, LoadOptimizer.manual(c.planning(), row, text(row.get("plate"))));
                }
                yield label;
            }
            case "reassign" -> {
                String previous = text(row.get("plate"));
                mandatory(c.note, "改派原因");
                require(!previous.equals(text(c.fields.get("plate"))), "请选择其他车辆");
                String replacement = assign(c, row, c.fields);
                var remaining = DispatchTrip.open(c.rows("batches"), previous);
                if (!remaining.isEmpty()) {
                    DispatchPlan.route(c, LoadOptimizer.remaining(c.planning(), remaining));
                }
                yield previous + " → " + replacement;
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
            String key = "handover".equals(c.action) ? "handoverSource" : "receiveSource";
            row.put(key, source);
            if (c.simulated()) row.put(key + "Simulated", true);
            else row.remove(key + "Simulated");
            detail+=" · 来源 "+source;
        }
        if (step.to() != null) {
            row.put("status", step.to());
        }
        if ("resubmit".equals(c.action)) RegulationPolicy.declare(c,row,text(row.get("objectClass")));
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
        if (batch.containsKey("observations")) {
            require(company.equals(batch.get("company")) && name.equals(batch.get("site"))
                    && code.equals(batch.get("code")), "已有证据的批次不能更改企业、产废点或类别");
        }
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
        batch.putAll(map("company", company, "companyId", org.get("id"), "siteId", site.get("id"),
            "zone", org.get("zone"), "site", name,
            "storage", storage.isEmpty() ? site.get("storage") : storage, "code", code,
            "waste", waste.get("name"), "name", waste.get("name"), "amount", amount, "manifest", manifest));
        return withNote(company + " · " + name + " · " + measure(amount) + " 吨", manifest);
    }

    private static String bookingInfo(Map<String,Object> batch) {
        return batch.get("slot") + " · " + batch.get("destination")
                + (batch.get("packages") == null ? "" : " · " + batch.get("packages") + " 件")
                + (batch.get("volume") == null ? "" : " · " + batch.get("volume") + " m³");
    }

    static void activateBooking(Change c, Map<String,Object> batch, Map<String,Object> booking) {
        var step = STEPS.get("book");
        require(step.from().contains(text(batch.get("status"))) && RegulationPolicy.determined(batch)
                && booking.equals(batch.get("demoBooking")), "企业预约意向尚未生效", 409);
        String detail = book(c, batch, booking);
        batch.put("status", step.to());
        batch.remove("demoBooking");
        c.event(batch, step.label(), "按企业已提交的预约意向生效 · " + detail, "系统");
    }

    private static String book(Change c, Map<String, Object> batch, Map<String, Object> booking) {
        String destination = mandatory(booking.get("destination"), "处置单位");
        var org = c.get("companies", destination, "name");
        require("处置单位".equals(org.get("type")) && "正常".equals(org.get("status")), "请选择正常的处置单位");
        String slot = LoadOptimizer.window(booking.get("slot"), "").slot();
        if(!text(booking.get("packages")).isEmpty()) {
            var n=quantity(booking.get("packages"),"包装件数",1,1000000);
            require(n.stripTrailingZeros().scale()<=0,"包装件数须为整数");
            batch.put("packages",n.intValueExact());
        }
        if(!text(booking.get("volume")).isEmpty()) batch.put("volume",mass(booking.get("volume"),"预计体积"));
        batch.put("slot", slot);
        linkPlan(c, batch);
        if (!destination.equals(batch.get("destination"))) batch.remove("permitCheck");
        batch.put("destination", destination);
        return bookingInfo(batch);
    }

    private static void linkPlan(Change c, Map<String,Object> batch) {
        if (batch.containsKey("weeklyPlanId")) return;
        String slot = text(batch.get("slot"));
        if (!DATE_PREFIX.matcher(slot).find()) return;
        var day = LocalDate.parse(validDate(slot.substring(0, 10)));
        var start = LocalDate.parse(LabForecast.period());
        if (day.isBefore(start) || !day.isBefore(start.plusDays(7))) return;
        // Dossiers are read newest first. Rejection supersedes an earlier accepted plan.
        c.rows("dossiers").stream()
                .filter(p -> "weekly".equals(p.get("kind")) && Objects.equals(p.get("company"), batch.get("company"))
                        && Objects.equals(p.get("site"), batch.get("site")) && Objects.equals(p.get("code"), batch.get("code"))
                        && (batch.get("siteId") == null || Objects.equals(p.get("source"), batch.get("siteId")))
                        && text(p.get("period")).equals(LabForecast.period()))
                .findFirst().filter(p -> "已排计划".equals(p.get("status")))
                .ifPresent(p -> batch.put("weeklyPlanId", p.get("id")));
    }

    static String assign(Change c, Map<String, Object> batch, Map<?, ?> fields) {
        String plate = mandatory(fields.get("plate"), "车牌号");
        String driver = mandatory(fields.get("driver"), "驾驶员");
        vehicle(c, batch, plate, decimal(batch.get("amount")), driver);
        String audit = "";
        if (!"adoptPlan".equals(c.action)) {
            if (fields.containsKey("previewModel")) require(LoadOptimizer.MODEL.equals(fields.get("previewModel")),
                    "调度模型已更新，请重新核对车辆", 409);
            if (fields.containsKey("metric") && text(batch.get("routeMetric")).isEmpty())
                DispatchPlan.select(batch, fields.get("metric"));
            audit = DispatchPlan.manual(c, batch, plate, fields.containsKey("note") ? text(fields.get("note")) : c.note);
        }
        linkPlan(c, batch);
        batch.put("plate", plate);
        batch.put("driver", driver);
        batch.remove("driverNode");
        batch.put("task", "YS-" + batch.get("id") + "-" + (history(batch, "events").size() + 1));
        return plate + " · " + driver + audit;
    }

    private static String handover(Change c, Map<String, Object> batch) {
        require("到达".equals(batch.get("driverNode")), "请先接单并记录到达，再办理现场交接", 409);
        Clearance.handover(c,batch);
        BigDecimal amount = mass(c.fields.get("handover"), "交接量");
        String plate = text(batch.get("plate"));
        vehicle(c, batch, plate, amount, text(batch.get("driver")));
        batch.put("handover", amount);
        batch.put("handoverAt", c.now);
        return measure(amount) + " 吨 · " + plate;
    }

    static boolean available(Map<String,Object> vehicle, String slot) {
        String from = text(vehicle.get("availableFrom")), to = text(vehicle.get("availableTo"));
        if (from.isEmpty() && to.isEmpty()) return true;
        var times = Pattern.compile("([0-9]{2}:[0-9]{2}) *[-–—~至] *([0-9]{2}:[0-9]{2})").matcher(slot);
        return times.find() && times.group(1).compareTo(from) >= 0 && times.group(2).compareTo(to) <= 0
                && times.group(2).compareTo(times.group(1)) > 0;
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
        var person = c.rows("people").stream()
            .filter(p -> "驾驶员".equals(p.get("role")) && driver.equals(p.get("name")))
            .findFirst().orElseThrow(() -> new RuleViolation(400, "缺少驾驶员档案"));
        require("正常".equals(person.get("status")) && text(person.get("expiry")).compareTo(day) >= 0,
                "驾驶员资质失效");
        // An assigned batch reserves its declared weight until its own handover has been recorded.
        require(available(vehicle, slot), "预约时段超出车辆可用时段");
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
                    && LoadOptimizer.normalizeSlot(slot).equals(LoadOptimizer.normalizeSlot(other.get("slot"))),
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
        if ("receive".equals(c.action)) DispatchTrip.requireReady(c, batch);
        BigDecimal amount = mass(c.fields.get("received"), "签收量");
        var vehicle = c.get("vehicles", text(batch.get("plate")), "plate");
        require(amount.compareTo(decimal(vehicle.get("capacity"))) <= 0, "签收量超过车辆核载");
        boolean corrected = "correct".equals(c.action);
        String detail = corrected ? correct(c, batch, amount) : measure(amount) + " 吨 · " + batch.get("destination");
        batch.put("received", amount);
        if (!corrected) batch.putAll(map("receivedAt", c.now, "receivedDay", TODAY));
        AlertWorkflow.compare(c, batch, corrected);
        DispatchTrip.checkReceipt(c, batch, decimal(vehicle.get("capacity")));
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
        for (String key : List.of("inboundNo", "settlementNo")) {
            if (batch.containsKey(key)) detail += " · 解除关联 " + batch.remove(key);
        }
        batch.putAll(map("receipt", "", "disposed", null, "disposedAt", null, "method", ""));
        return detail;
    }

    private static String dispose(Change c, Map<String, Object> batch) {
        BigDecimal amount = mass(c.fields.get("disposed"), "处置量");
        require(amount.compareTo(decimal(batch.get("received"))) == 0, "本次须全量处置，请核对签收量");
        String receipt = mandatory(c.fields.get("receipt"), "处置回执号");
        BatchIndex.checkReceipt(c, receipt);
        String method = mandatory(c.fields.get("method"), "处置方式");
        batch.putAll(map("disposed", amount, "disposedAt", c.now, "receipt", receipt, "method", method));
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
        batch.put("manifestRevision", history(batch, "events").size() + 1);
        batch.put("manifestStatus",status);
        batch.put("manifestWeight",value);
        return (previous.isEmpty()||previous.equals(manifest)?manifest:previous+" → "+manifest)
                +" · "+status+(value==null?"":" · "+measure(value)+" 吨");
    }
}
