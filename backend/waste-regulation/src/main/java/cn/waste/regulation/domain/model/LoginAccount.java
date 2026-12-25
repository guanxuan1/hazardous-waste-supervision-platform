package cn.waste.regulation.domain.model;

import cn.waste.regulation.domain.RuleViolation;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static cn.waste.regulation.domain.Values.*;

/** Internal authentication record. Never include this object in a response. */
public record LoginAccount(Actor actor, String passwordHash) {
    public static final String INVALID = "账号或密码不正确，或账号已停用";
    public static final String EXPIRED = "登录已失效，请重新登录";

    public static String key(String account) {
        return Normalizer.normalize(text(account), Normalizer.Form.NFKC).strip().toLowerCase(Locale.ROOT);
    }

    public static String digits(String input) {
        if (input == null || input.length() > 32 || !input.matches("[0-9+()（）\\s-]+")) return "";
        String digits = input.replaceAll("[^0-9]", "");
        return digits.length() >= 7 && digits.length() <= 16 ? digits : "";
    }

    public static String companyType(String role) {
        return switch (text(role)) {
            case "企业经办人" -> "产废企业";
            case "处置员", "驾驶员", "调度员" -> "处置单位";
            default -> "";
        };
    }

    // Only the original city dispatch position is outside an enterprise. A missing mapping is not a city grant.
    public static boolean cityDispatch(String role, String company) {
        return "调度员".equals(role) && "园区监管中心".equals(company);
    }

    public static List<String> roles(Actor owner) {
        if (!"company".equals(owner.type())) return List.of();
        return switch (owner.role()) {
            case "企业经办人" -> List.of("企业经办人");
            case "处置员" -> List.of("处置员", "驾驶员", "调度员");
            default -> List.of();
        };
    }

    public static void requireManager(Actor actor) {
        require("company".equals(actor.type()) && !actor.initial(), "请由已修改初始密码的企业账号管理员工", 403);
    }

    // Use the live source instead of carrying a stale business role or company name on the credential.
    public static LoginAccount fromSource(String id, String type, String account, String hash, long revision,
                                          boolean initial, String employeeName, String employeePhone, String employeeRole,
                                          Map<String,Object> source) {
        String company = text(source.get("name")), zone = text(source.get("zone"));
        String status = text(source.get("status"));
        if ("platform".equals(type)) {
            String role = text(source.get("role"));
            if (!"启用".equals(status) || !ROLES.contains(role) || !account.equals(source.get("account"))) return null;
            var actor = new Actor(id, type, account, company, "", role, "", text(source.get("company")), zone, revision, initial);
            return new LoginAccount(actor, hash);
        }
        String ownerRole = switch (text(source.get("type"))) {
            case "产废企业" -> "企业经办人";
            case "处置单位" -> "处置员";
            default -> "";
        };
        if (!"正常".equals(status) || ownerRole.isEmpty()) return null;
        String companyId = text(source.get("id")), contact = text(source.get("contact"));
        var owner = new Actor(companyId, "company", account, contact.isBlank() ? company : contact,
                text(source.get("phone")), ownerRole, companyId, company, zone, revision, initial);
        if ("company".equals(type)) return new LoginAccount(owner, hash);
        if (!"employee".equals(type) || !roles(owner).contains(employeeRole)) return null;
        return new LoginAccount(new Actor(id, type, account, employeeName, employeePhone, employeeRole,
                companyId, company, zone, revision, initial), hash);
    }

    public static LoginAccount checked(LoginAccount login, long revision) {
        if (login == null || login.actor.revision() != revision) throw new RuleViolation(401, EXPIRED);
        return login;
    }

    @Override public String toString() { return "LoginAccount[redacted]"; }
}
