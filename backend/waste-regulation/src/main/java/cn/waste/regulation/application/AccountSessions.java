package cn.waste.regulation.application;

import cn.waste.regulation.domain.RuleViolation;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/** Short-lived opaque sessions, separate from persistent account credentials. */
public final class AccountSessions {
    private record Ticket(String id, long revision, long expires, Actor dispatch) {}
    private record Failures(long until, int count) {}
    private final Map<String,Ticket> tickets = new ConcurrentHashMap<>();
    private final Map<String,Failures> failures = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final AccountService accounts;

    public AccountSessions(AccountService accounts) {
        this.accounts = accounts;
    }

    public Actor find(String token) {
        if (token == null || token.isBlank()) return null;
        Ticket ticket = tickets.get(token);
        if (ticket == null) return null;
        if (System.currentTimeMillis() < ticket.expires()) {
            try {
                return accounts.resolve(ticket.id(), ticket.revision());
            } catch (RuleViolation e) {
                if (e.status() != 401 && e.status() != 403) throw e;
            }
        }
        tickets.remove(token);
        return null;
    }

    public Actor require(String token) {
        Actor actor = find(token);
        if (actor == null) throw new RuleViolation(401, "请先登录，或重新登录已过期的账号");
        return actor;
    }

    public String issue(String previous, Actor actor) {
        logout(previous);
        long now = System.currentTimeMillis();
        tickets.values().removeIf(ticket -> ticket.expires() <= now ||
                (ticket.id().equals(actor.id()) && ticket.revision() != actor.revision()));
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        tickets.put(token, new Ticket(actor.id(), actor.revision(), now + Duration.ofHours(8).toMillis(), bindDispatch(actor)));
        return token;
    }

    private Actor bindDispatch(Actor operator) {
        var local = accounts.bootstrap();
        String account = local.dispatchAccount(operator);
        if (account == null) return null;
        String password = local.workspacePassword(account);
        if (password == null) return null;
        try {
            return attempt(account, () -> accounts.login(account, password));
        } catch (RuleViolation e) {
            // Missing or outdated staff credentials must not disable normal monitoring.
            return null;
        }
    }

    public Actor dispatch(String token, Actor operator) {
        Ticket ticket = tickets.get(token);
        if (ticket == null || ticket.dispatch() == null || !ticket.id().equals(operator.id())
                || ticket.revision() != operator.revision() || ticket.expires() <= System.currentTimeMillis()) return null;
        Actor staff = ticket.dispatch();
        if (!staff.account().equals(accounts.bootstrap().dispatchAccount(operator))) return null;
        try {
            return staff.equals(accounts.resolve(staff.id(), staff.revision())) ? staff : null;
        } catch (RuleViolation e) {
            if (e.status() != 401 && e.status() != 403) throw e;
            return null;
        }
    }

    public Actor mobileDriver(Actor operator, Actor dispatch) {
        var local = accounts.bootstrap();
        if (dispatch != null) {
            Actor driver = local.workspaceDriver();
            return driver != null && dispatch.companyId().equals(driver.companyId()) ? driver : null;
        }
        // A city dispatcher acts under its own role. Do not create a delegated grant.
        if (!LoginAccount.cityDispatch(operator.role(), operator.company()) || !operator.companyId().isEmpty()
                || !local.workspaceDispatcher(operator)) return null;
        return local.workspaceDriver();
    }

    public void refreshPlatformLogins() {
        accounts.bootstrap().refresh();
    }

    public void logout(String token) {
        if (token != null) tickets.remove(token);
    }

    // Reserve an attempt before checking a password so parallel requests count, too.
    public <T> T attempt(String account, Supplier<T> operation) {
        if (account == null || account.isBlank() || account.length() > 120)
            throw new RuleViolation(400, "请输入有效账号");
        String key = Normalizer.normalize(account.strip(), Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        long now = System.currentTimeMillis();
        failures.values().removeIf(entry -> entry.until() <= now);
        failures.compute(key, (k, last) -> {
            if (last == null) return new Failures(now + 60_000, 1);
            if (last.count() >= 10) throw new RuleViolation(429, "尝试次数过多，请稍后再试");
            return new Failures(last.until(), last.count() + 1);
        });
        T actor = operation.get();
        failures.remove(key);
        return actor;
    }
}
