package cn.waste.regulation.application;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.repository.RegistrationRepository;

import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.model.LoginAccount.digits;

/** Local-only SMS simulator. Neither a challenge nor the applicant login grants access to business data. */
public final class RegistrationService {
    private final RegistrationRepository repository;
    private record Challenge(String phone, String purpose, String code, long expires) {}
    private final Map<String,Challenge> challenges = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    public RegistrationService(RegistrationRepository repository) { this.repository = repository; }

    public List<String> zones() { return repository.registrationZones(); }

    private static String phone(Map<String,Object> fields) {
        String value = digits(text(fields.get("phone")));
        require(value.matches("1[3-9][0-9]{9}"), "请填写有效的 11 位手机号码");
        return value;
    }

    public synchronized Map<String,Object> simulate(Map<String,Object> fields) {
        String mobile = phone(fields), purpose = text(fields.get("purpose"));
        require(Set.of("register", "recover").contains(purpose), "验证码用途无效");
        long now = System.currentTimeMillis();
        challenges.values().removeIf(c -> c.expires() <= now || (c.phone().equals(mobile) && c.purpose().equals(purpose)));
        require(challenges.size() < 256, "模拟验证服务繁忙，请稍后再试", 429);
        String ticket = UUID.randomUUID().toString();
        String code = Integer.toString(100000 + random.nextInt(900000));
        challenges.put(ticket, new Challenge(mobile, purpose, code, now + 300_000));
        return map("simulated", true, "ticket", ticket, "code", code, "seconds", 300);
    }

    private static String field(Map<String,Object> fields, String key, String label, int max) {
        String value = mandatory(fields.get(key), label);
        require(value.length() <= max, label + "过长");
        return value;
    }

    private static String password(Map<String,Object> fields) {
        Object password = fields.get("password");
        require(password instanceof String && ((String)password).length() <= 256, "请输入有效密码");
        return (String) password;
    }

    public Map<String,Object> apply(Map<String,Object> fields, boolean reset) {
        String mobile = phone(fields), password = password(fields);
        AccountService.checkPassword(password, mobile);
        require(password.equals(fields.get("confirm")), "两次密码不一致");
        Map<String,Object> form = map("phone", mobile);
        if (reset) {
            form.put("account", field(fields,"account","企业或员工登录账号",120));
        } else {
            require(Boolean.TRUE.equals(fields.get("terms")), "请阅读注册须知并确认服务条款与声明");
            String credit = text(fields.get("creditCode")).toUpperCase(Locale.ROOT);
            require(credit.matches("[0-9A-HJ-NPQRTUWXY]{18}"), "请核对 18 位统一社会信用代码");
            form.putAll(map("account",credit, "creditCode",credit, "terms","2026-12-v1",
                    "company",field(fields,"company","企业名称",120), "zone",field(fields,"zone","属地",80),
                    "contact",field(fields,"contact","联系人",64), "address",field(fields,"address","企业地址",240)));
        }
        Challenge sms = challenges.remove(text(fields.get("ticket")));
        require(sms != null && sms.expires()>System.currentTimeMillis() && sms.phone().equals(mobile)
                && sms.purpose().equals(reset ? "recover" : "register") && sms.code().equals(text(fields.get("code"))),
                "模拟验证码无效或已过期，请重新获取");
        return receipt(repository.applyRegistration(form, Passwords.encode(password), reset));
    }

    // Recovery applicants must never receive company or employee data on the basis of a simulated code.
    private static Map<String,Object> receipt(Map<String,Object> form) {
        if (!"找回密码".equals(form.get("kind"))) return form;
        var view = new LinkedHashMap<String,Object>();
        for (String key : List.of("id", "kind", "status", "revision", "submittedAt", "note", "reviewedAt"))
            if (form.containsKey(key)) view.put(key, form.get(key));
        return view;
    }

    public Map<String,Object> progress(Map<String,Object> fields) {
        String id = field(fields, "id", "受理编号", 40).toUpperCase(Locale.ROOT);
        String password = password(fields);
        Map<String,Object> changes = Boolean.TRUE.equals(fields.get("submit"))
                ? map("contact",field(fields,"contact","联系人",64),"address",field(fields,"address","企业地址",240),
                      "revision",text(fields.get("revision"))) : Map.of();
        return receipt(repository.registrationProgress(id, hash -> Passwords.verify(password, hash), changes));
    }

    public List<Map<String,Object>> pending(Actor actor) {
        return repository.pendingRegistrations(actor);
    }

    public Map<String,Object> review(Actor actor, String id, int revision, String decision, String note, boolean checked) {
        require(Set.of("通过审核", "退回修改", "不予通过").contains(text(decision)), "请选择审核结果");
        require(!"通过审核".equals(decision) || checked, "请先线下核实主体身份和经办人授权");
        String reason = mandatory(note,"核验依据或退回原因");
        require(reason.length() <= 400, "审核意见请控制在 400 字内");
        return repository.reviewRegistration(actor, mandatory(id,"受理编号"), revision, decision, reason);
    }
}
