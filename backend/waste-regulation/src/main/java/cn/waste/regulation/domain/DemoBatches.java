package cn.waste.regulation.domain;

import java.util.*;

import static cn.waste.regulation.domain.Values.*;

/** Local Dongguan walkthrough. Each user still makes their own decision on one version. */
final class DemoBatches {
    private DemoBatches() {}

    static void apply(Change c, Map<String,Object> b) {
        if ("demoDeclare".equals(c.action)) {
            require(b == null && "企业经办人".equals(c.role), "仅产废企业可新建演练申报", 403);
            declare(c);
            return;
        }
        require(b != null, "请选择申报批次");
        if ("demoCollect".equals(c.action)) {
            DemoCollection.transport(c, b);
            return;
        }
        require(Boolean.TRUE.equals(b.get("demoBatch")), "仅限东莞模拟申报", 403);
        switch (c.action) {
            case "demoReview" -> review(c, b);
            case "demoHandover" -> {
                require("驾驶员".equals(c.role), "请由本次任务司机交接", 403);
                require("已派车".equals(b.get("status")) && "到达".equals(b.get("driverNode")), "请先接单、到达", 409);
                if (!Clearance.photo(b)) DemoProof.attach(c, b, "现场影像");
                c.batchStep(c.id, "handover", map("handover", c.fields.get("handover"), "weightSource", "过磅单",
                        "note", "模拟过磅 · 司机核对交接量"), true);
                DemoCollection.transport(c, b);
            }
            case "demoReceive" -> {
                require("处置员".equals(c.role), "请由接收单位签收", 403);
                c.batchStep(c.id, "receive", map("received", c.fields.get("received"), "weightSource", "过磅单",
                        "note", "模拟过磅 · 处置企业核对入厂签收量"), true);
            }
            case "demoDispose" -> dispose(c, b);
            case "demoConfirm" -> confirm(c, b);
            default -> throw new RuleViolation(400, "未知演练操作");
        }
    }

    private static void declare(Change c) {
        var fields = new LinkedHashMap<>(c.fields);
        // The local receipt and manifest must not masquerade as external system identifiers.
        fields.put("manifest", "LD-SIM-" + UUID.randomUUID().toString().substring(0, 13).toUpperCase(Locale.ROOT));
        mandatory(fields.get("objectClass"), "监管对象分类");
        mandatory(fields.get("declarationBasis"), "申报依据");
        c.batchStep("", "save", fields, false);
        var b = c.rows("batches").getFirst();
        b.put("demoBatch", true);
        var booking = map("destination", mandatory(fields.get("destination"), "预约接收单位"),
                "slot", LoadOptimizer.window(fields.get("slot"), "").slot());
        checkDestination(c, booking);
        b.put("demoBooking", booking);
        c.event(b, "提交预约意向", "东莞模拟 · 审批后生效 · " + booking.get("destination") + " · " + booking.get("slot"));
        DemoCollection.origin(c, b);
    }

    private static void checkDestination(Change c, Map<String,Object> booking) {
        var org = c.get("companies", text(booking.get("destination")), "name");
        require("处置单位".equals(org.get("type")) && "正常".equals(org.get("status"))
                && "dongguan".equals(org.get("scenario")), "请核对东莞模拟接收单位", 409);
    }

    private static void review(Change c, Map<String,Object> b) {
        require("审批员".equals(c.role), "请由分局审批员核验", 403);
        require(RegulationPolicy.HOLD.equals(b.get("status")) && "待审批".equals(b.get("resumeStatus"))
                && "申请核定".equals(b.get("certainty")) && b.get("demoBooking") instanceof Map<?,?>,
                "请按当前状态分步核查", 409);
        var booking = RegulationPolicy.mapFrom((Map<?,?>) b.get("demoBooking"));
        checkDestination(c, booking);
        require(booking.get("slot").equals(c.fields.get("slot")) && booking.get("destination").equals(c.fields.get("destination")),
                "企业预约意向已变更，请重新核对", 409);
        c.batchStep(c.id, "classify", c.fields, false);
        c.batchStep(c.id, "approve", map("note", c.note), false);
        // Only the previously submitted enterprise request can take effect here.
        BatchWorkflow.activateBooking(c, b, booking);
        var permit = map("destination", booking.get("destination"), "scope", c.fields.get("scope"),
                "expiry", c.fields.get("expiry"), "note", "模拟许可核验 · " + mandatory(c.fields.get("permitBasis"), "核验依据"));
        c.batchStep(c.id, "verifyPermit", permit, true);
    }

    private static void dispose(Change c, Map<String,Object> b) {
        require("处置员".equals(c.role), "请由接收单位办理处置", 403);
        String manifest = text(b.get("manifest"));
        require(manifest.startsWith("LD-SIM-") && manifest.equals(c.fields.get("manifest"))
                && !"已退回".equals(b.get("manifestStatus")), "联单已变更，请分步办理", 409);
        require(text(c.fields.get("receipt")).startsWith("HZ-SIM-"), "请核对模拟回执编号");
        c.batchStep(c.id, "dispose", c.fields, false);
        DemoProof.attach(c, b, "处置凭证");
        if (!Set.of("已确认", "已办结").contains(text(b.get("manifestStatus"))) || b.get("manifestWeight") == null
                || decimal(b.get("manifestWeight")).compareTo(decimal(b.get("received"))) != 0) {
            c.batchStep(c.id, "link", map("manifest", manifest, "manifestStatus", "已确认",
                    "manifestWeight", b.get("received"), "note", "模拟联单回填 · 以本次签收净重为准"), true);
        }
        confirm(c, b);
    }

    private static void confirm(Change c, Map<String,Object> b) {
        require(TraceInput.PARTIES.contains(c.role) && c.role.equals(c.fields.getOrDefault("party", c.role)),
                "只能由联单当事方本人确认", 403);
        require(Set.of("已确认", "已办结").contains(text(b.get("manifestStatus"))), "请先核对当前联单", 409);
        if ("企业经办人".equals(c.role)) DemoCollection.ledger(c, b);
        c.batchStep(c.id, "collect", map("kind", "confirm", "party", c.role, "manifest", c.fields.get("manifest"),
                "receipt", c.fields.get("receipt"), "at", c.now, "source", "东莞测试版",
                "recordId", UUID.randomUUID().toString(), "note", "本人核对联单、处置回执及签收净重"), false);
    }
}
