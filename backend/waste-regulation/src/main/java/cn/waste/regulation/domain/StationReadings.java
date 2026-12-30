package cn.waste.regulation.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Auxiliary readings are scoped to one pumping session. They must never replace a scale ticket or a bill. */
final class StationReadings {
    private StationReadings() {}

    static void record(Change c,Map<String,Object> r) {
        var f=c.fields;
        String kind=mandatory(f.get("sourceKind"),"计量来源");
        require(Set.of("管路流量","视频液位","仪表影像").contains(kind),"请选择现场来源");
        String device=mandatory(f.get("instrument"),"原仪表或罐体编号");
        for (String key:List.of("tripNo","station","pumpingAt","waterType"))
            require(!f.containsKey(key) || Objects.equals(r.get(key),f.get(key)),"来源不属于本站本次接水",409);
        var readings=history(r,"meterReadings");
        String ref=mandatory(f.get("reference"),"原始记录编号");
        require(readings.stream().noneMatch(e -> ref.equals(e.get("reference")) && kind.equals(e.get("sourceKind"))
                && device.equals(e.get("instrument"))), "同一仪表的本次记录已保留",409);
        var result=map("sourceKind",kind,"instrument",device,"reference",ref,"operator",c.actor.name(),
                "at",c.now,"tripNo",r.get("tripNo"),"station",r.get("station"),"pumpingAt",r.get("pumpingAt"),
                "waterType",r.get("waterType"),"note",c.note);
        BigDecimal volume=null;
        String reason="";
        if ("仪表影像".equals(kind)) {
            reason="仅作原仪表佐证";
        } else {
            var start=quantity(f.get("startReading"),"起始读数",0,100000000);
            var end=quantity(f.get("endReading"),"结束读数",0,100000000);
            var condition=mandatory(f.get("condition"),"现场条件");
            result.putAll(map("startReading",start,"endReading",end,"condition",condition));
            if ("管路流量".equals(kind)) {
                String expiry=validDate(f.get("calibration"));
                String from=mandatory(f.get("fromTime"),"泵送开始时间"), to=mandatory(f.get("toTime"),"泵送结束时间");
                require(from.matches("([01][0-9]|2[0-3]):[0-5][0-9]") && to.matches("([01][0-9]|2[0-3]):[0-5][0-9]")
                        && from.compareTo(to)<=0, "请按时间顺序登记泵送时间");
                result.putAll(map("calibration",expiry,"unit","m³","fromTime",from,"toTime",to));
                if (expiry.compareTo(TODAY)<0 || !"无清零或回流".equals(condition) || end.compareTo(start)<=0)
                    reason="流量校准或累计读数无效，剔除";
                else volume=end.subtract(start);
            } else {
                String table=text(f.get("tankTable")), direction=mandatory(f.get("tankSide"),"罐体用途");
                require(Set.of("接收罐","供液罐").contains(direction),"请选择罐体用途");
                result.putAll(map("tankTable",table,"tankSide",direction,"unit","cm"));
                if (!"刻度清晰、液面稳定、姿态正常".equals(condition) || table.isEmpty())
                    reason="影像条件或罐容表不足，仅作佐证";
                else {
                    // Use the volumes at the exact two calibrated marks. Tank geometry need not be linear.
                    var first=quantity(f.get("fromVolume"),"起始刻度对应容积",0,100000000);
                    var last=quantity(f.get("toVolume"),"结束刻度对应容积",0,100000000);
                    result.putAll(map("fromVolume",first,"toVolume",last));
                    int sign="接收罐".equals(direction)?1:-1;
                    require(start.compareTo(end)==-sign && first.compareTo(last)==-sign,"刻度和标定容积变化方向与罐体用途不符");
                    volume=last.subtract(first).abs();
                }
            }
        }
        if (volume!=null) {
            result.put("volume",volume);
            var basis=text(f.get("densityBasis"));
            if (basis.isEmpty() || text(f.get("density")).isEmpty()) reason="密度或依据缺失，仅保留体积";
            else {
                var density=mass(f.get("density"),"废水密度");
                var tonnes=volume.multiply(density).movePointLeft(3).setScale(3,RoundingMode.HALF_UP);
                require(tonnes.signum()>0,"换算重量过小，请核实计量单位");
                result.putAll(map("density",density,"densityBasis",basis,"tonnes",tonnes));
            }
        }
        result.put("reason",reason);
        readings.add(result);
        compare(c,r,null);
        c.event(r,"登记"+kind,device+" · "+ref+" · "+(reason.isEmpty()?measure(result.get("tonnes"))+" 吨":reason));
    }

    static void compare(Change c,Map<String,Object> r,BigDecimal measured) {
        Map<String,BigDecimal> amounts=new LinkedHashMap<>();
        for (var item:history(r,"meterReadings")) {
            if (!Objects.equals(item.get("pumpingAt"),r.get("pumpingAt")) || "仪表影像".equals(item.get("sourceKind"))) continue;
            String id=text(item.get("instrument"));
            if (item.get("tonnes")!=null) amounts.put(id,decimal(item.get("tonnes")));
            else amounts.remove(id);
        }
        // Empty IDs are forbidden for instruments. A declared net amount has no scale ID,
        // even when this session also retained an earlier gross weight.
        if (measured!=null) amounts.put(WaterMetering.net(r)?"":text(r.get("scaleId")),measured);
        var summary=map("sources",amounts.size(),"status","可比来源不足，暂停比对");
        if (amounts.size()>=2) {
            var diff=Collections.max(amounts.values()).subtract(Collections.min(amounts.values()));
            var rule=c.rows("rules").stream().filter(x -> WEIGHT_RULE.equals(x.get("id"))).findFirst();
            summary.putAll(map("difference",diff,"status","无启用限值，保留极差"));
            if (rule.isPresent() && RuleGovernance.enabled(rule.get())) {
                BigDecimal limit=decimal(rule.get().get("value"));
                boolean disputed=diff.compareTo(limit)>0;
                summary.putAll(map("limit",limit,"status",disputed?"超限待核查":"比对通过"));
                r.put("meterReviewPending",disputed && measured!=null);
            }
        }
        r.put("meterSummary",summary);
    }

    static void review(Change c,Map<String,Object> r) {
        c.allow("审批员","核查员");
        require(Boolean.TRUE.equals(r.get("meterReviewPending")) && r.get("verifiedAmount")!=null,
                "没有待核查的多源计量差异",409);
        var adopted=mass(c.fields.get("adopted"),"采用值");
        boolean recorded=adopted.compareTo(decimal(r.get("verifiedAmount")))==0 || history(r,"meterReadings").stream()
                .anyMatch(e -> e.get("tonnes")!=null && decimal(e.get("tonnes")).compareTo(adopted)==0);
        require(recorded,"请从本次原始读数中选择采用值，保留本站主计量记录");
        String basis=mandatory(c.note,"核查标定和采用原因");
        r.putAll(map("meterReviewPending",false,"meterReview",map("at",c.now,"reviewer",c.actor.name(),"adopted",adopted,"basis",basis)));
        c.event(r,"核查多源计量",measure(adopted)+" 吨 · "+basis);
    }
}
