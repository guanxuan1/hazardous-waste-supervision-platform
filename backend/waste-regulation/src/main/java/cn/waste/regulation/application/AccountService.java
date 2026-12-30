package cn.waste.regulation.application;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import cn.waste.regulation.domain.repository.AccountRepository;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.model.LoginAccount.*;

public record AccountService(AccountRepository repository, BootstrapPasswords bootstrap) {
    public Set<String> configuredPlatforms() {
        return repository.configuredPlatforms();
    }

    // Resolve before rate limiting so a local demo name and its original login share the same limit.
    public String canonicalLogin(String account) {
        String name = key(account);
        for (var item : bootstrap.loginAliases().entrySet()) {
            if (name.equals(key(item.getKey())) && repository.findLogin(name) == null) return item.getValue();
        }
        return account;
    }

    public String demoPin(String alias) {
        if (alias == null || alias.isBlank()) return null;
        String account = canonicalLogin(alias);
        String preset = bootstrap.demoDefault(account, alias);
        if (preset == null) return null;
        // Old local databases may already have the same public preset saved as a personal password.
        LoginAccount entry = repository.findLogin(key(account));
        return entry != null && "platform".equals(entry.actor().type()) && matches(entry, preset) ? preset : null;
    }

    public Actor login(String account, String password) {
        LoginAccount entry = repository.findLogin(key(account));
        require(entry != null && matches(entry, password), INVALID, 401);
        return entry.actor();
    }

    public Actor resolve(String id, long revision) {
        return repository.resolveLogin(id, revision).actor();
    }

    public Actor update(Actor actor, String currentPassword, String account, String password) {
        require(actor != null, EXPIRED, 401);
        return repository.changeAccount(actor, current -> {
            Actor self = current.actor();
            require(matches(current, currentPassword), "当前密码不正确", 403);
            boolean rename = !text(account).isEmpty() && !text(account).equals(self.account());
            boolean changePassword = password != null && !password.isEmpty();
            require(rename || changePassword, "请填写新账号或新密码");
            if (rename) {
                require("company".equals(self.type()), "仅企业主账号可修改登录账号", 403);
                require(!self.initial() || changePassword, "请同时修改初始密码", 403);
            }
            String hash = current.passwordHash();
            if (changePassword) {
                checkPassword(password, self.phone());
                require(!Passwords.same(password, currentPassword), "新密码不能与原密码相同");
                hash = Passwords.encode(password);
            }
            var changed = new Actor(self.id(), self.type(), rename ? username(account) : self.account(),
                    self.name(), self.phone(), self.role(), self.companyId(), self.company(), self.zone(),
                    self.revision() + 1, false, self.dongguanReviewer());
            return new LoginAccount(changed, hash);
        });
    }

    public Actor addEmployee(Actor actor, String account, String name, String phone, String role, String password) {
        require(actor != null, EXPIRED, 401);
        return repository.changeAccount(actor, current -> {
            Actor owner = current.actor();
            requireManager(owner);
            String employee = mandatory(name, "员工姓名"), contact = mandatory(phone, "员工电话");
            require(employee.length() <= 64, "员工姓名不能超过64个字符");
            require(!digits(contact).isEmpty(), "请填写有效的员工电话");
            String login = text(account).isEmpty() ? digits(contact) : username(account);
            var allowed = LoginAccount.roles(owner);
            String assigned = text(role).isEmpty() && allowed.size() == 1 ? allowed.getFirst() : text(role);
            require(allowed.contains(assigned), "该企业不可分配此岗位", 403);
            checkPassword(password, contact);
            var child = new Actor("YG-" + UUID.randomUUID(), "employee", login, employee, contact, assigned,
                    owner.companyId(), owner.company(), owner.zone(), 1, true);
            return new LoginAccount(child, Passwords.encode(password));
        });
    }

    public List<Actor> employees(Actor actor) {
        require(actor != null, EXPIRED, 401);
        return repository.employees(actor);
    }

    public List<String> roles(Actor actor) {
        require(actor != null, EXPIRED, 401);
        return LoginAccount.roles(resolve(actor.id(), actor.revision()));
    }

    private boolean matches(LoginAccount entry, String password) {
        if (password == null || password.isBlank() || password.length() > 256) return false;
        if (entry.passwordHash() != null) return Passwords.verify(password, entry.passwordHash());
        Actor actor = entry.actor();
        if (!actor.initial()) return false;
        return switch (actor.type()) {
            case "company" -> Passwords.same(digits(password), digits(actor.phone()));
            case "platform" -> Passwords.same(password, bootstrap.initial(actor.account()));
            default -> false;
        };
    }

    private static String username(String value) {
        String account = mandatory(value, "登录账号");
        String normalized = key(account);
        require(normalized.matches("[\\p{L}\\p{N}._@-]{1,64}"), "账号可使用文字、数字、点、下划线、短横线和@，最多64个字符");
        require(!"system".equals(normalized), "系统保留账号不可使用");
        return account;
    }

    static void checkPassword(String password, String phone) {
        require(password != null && !password.isBlank(), "请填写密码");
        int size = password.codePointCount(0, password.length());
        require(size >= 8 && size <= 72, "密码长度应为8至72个字符");
        require(!Passwords.same(digits(password), digits(phone)), "密码不能与联系电话相同");
    }
}
