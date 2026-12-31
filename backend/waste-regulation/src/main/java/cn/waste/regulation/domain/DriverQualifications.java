package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Evidence;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Only the workflow summary belongs on the shared personnel record. */
public final class DriverQualifications {
    private DriverQualifications() {}

    public static boolean reviewer(Actor actor, Map<String,Object> person) {
        return "platform".equals(actor.type()) && (ADMIN.equals(actor.role())
                || ("审批员".equals(actor.role()) && actor.covers(person.get("zone"))));
    }

    static boolean command(Change c, Map<String,Object> person) {
        if (!"people".equals(c.key) || !Set.of("submitDriverQualification","reviewDriverQualification").contains(c.action))
            return false;
        require(person != null && "驾驶员".equals(person.get("role")), "请核对驾驶员档案",409);
        if ("submitDriverQualification".equals(c.action)) submit(c,person);
        else review(c,person);
        return true;
    }

    private static void submit(Change c,Map<String,Object> person) {
        require("驾驶员".equals(c.role) && c.visible("people",person) && c.actor.name().equals(person.get("name"))
                && c.actor.company().equals(person.get("company")), "仅驾驶员本人可提交证件",403);
        require(c.rows("people").stream().filter(p -> "驾驶员".equals(p.get("role"))
                && c.actor.name().equals(p.get("name")) && c.actor.company().equals(p.get("company"))).count()==1,
                "驾驶员档案不唯一，请联系管理员",409);
        require(!(person.get("driverReview") instanceof Map<?,?> previous && "审核中".equals(previous.get("status"))),
                "证件已提交，请等待审核",409);
        var fields = c.fields;
        var form = map("personId",c.id,"company",c.actor.company(),"submittedBy",c.actor.id(),"submittedAt",c.now);
        for (String key:List.of("identityNo","licenseName","licenseNo","vehicleType","longTerm","certificateNo","category")) {
            String value=mandatory(fields.get(key),"完整证件信息");
            require(value.length()<=100,"证件字段过长");
            form.put(key,value);
        }
        require(c.actor.name().equals(form.get("licenseName")),"驾驶证姓名与当前驾驶员不一致");
        require(text(form.get("identityNo")).matches("[0-9]{17}[0-9Xx]"),"请核对身份证号码");
        require(Set.of("是","否").contains(form.get("longTerm")),"请核对驾驶证有效期");
        for (String key:List.of("issued","licenseStart","certificateStart","certificateEnd"))
            form.put(key,validDate(fields.get(key)));
        String expiry=text(form.get("certificateEnd"));
        if ("否".equals(form.get("longTerm"))) {
            String end=validDate(fields.get("licenseEnd"));
            form.put("licenseEnd",end);
            if (end.compareTo(expiry)<0) expiry=end;
        }
        require(text(form.get("issued")).compareTo(text(form.get("licenseStart")))<=0
                && text(form.get("licenseStart")).compareTo(TODAY)<=0 && text(form.get("certificateStart")).compareTo(TODAY)<=0
                && expiry.compareTo(TODAY)>=0,"请核对初次领证日期和证件有效期");
        String number="SJ-"+UUID.randomUUID();
        for (String key:List.of("licenseFront","licenseBack","certificate")) {
            require(fields.get(key) instanceof Map<?,?>,"请上传驾驶证正副页和从业资格证照片");
            var file=(Map<?,?>)fields.get(key);
            var image=Evidence.from(number,map("name",file.get("name"),"dataURL",file.get("dataURL")));
            require(image.mime().startsWith("image/"),"证件照片仅支持 PNG 或 JPEG");
            form.put(key,map("name",image.name(),"sha256",image.hash(),"dataURL",file.get("dataURL")));
        }
        form.put("id",number);
        c.qualification=form;
        person.put("driverReview",map("id",number,"status","审核中","submittedAt",c.now,"expiry",expiry,
                "name",person.get("name"),"company",person.get("company")));
        c.event(person,"驾驶员资质送审",number);
    }

    public static void pending(Actor actor, Map<String,Object> person, String id) {
        require(reviewer(actor,person),"无权审核此驾驶员证件",403);
        require(person.get("driverReview") instanceof Map<?,?> review && "审核中".equals(review.get("status"))
                && id.equals(review.get("id")) && "驾驶员".equals(person.get("role"))
                && Objects.equals(person.get("name"),review.get("name"))
                && Objects.equals(person.get("company"),review.get("company")),"资料或档案已变化，请刷新后核对",409);
    }

    private static void review(Change c,Map<String,Object> person) {
        String id=mandatory(c.fields.get("applicationId"),"送审编号");
        pending(c.actor,person,id);
        String decision=mandatory(c.fields.get("decision"),"审核结果");
        require(Set.of("通过审核","退回补正").contains(decision),"审核结果无效");
        require(!c.note.isBlank() && c.note.length()<=300,"请填写 300 字以内的审核意见");
        var review=RegulationPolicy.mapFrom((Map<?,?>)person.get("driverReview"));
        if ("通过审核".equals(decision)) {
            require(Boolean.TRUE.equals(c.fields.get("checked")),"请核对证件原件后确认");
            require(validDate(review.get("expiry")).compareTo(TODAY)>=0,"证件已过期，请退回补正",409);
            person.put("expiry",review.get("expiry"));
        }
        review.putAll(map("status",decision,"reviewedAt",c.now,"reviewedBy",c.actor.account(),"note",c.note));
        person.put("driverReview",review);
        c.event(person,"驾驶员资质"+decision,id);
    }
}
