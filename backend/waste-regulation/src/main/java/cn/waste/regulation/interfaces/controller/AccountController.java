package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.AccountService;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.interfaces.dto.AccountView;
import java.util.List;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/account")
public class AccountController {
    public static final String COOKIE = "WASTE_SESSION";
    public static final String ACTOR = "waste.actor";
    public record Credentials(String account, String password) {}
    public record DemoSelection(String account) {}
    public record Update(String currentPassword, String account, String password) {}
    public record Employee(String account, String name, String phone, String role, String password) {}
    public record Profile(AccountView user, List<AccountView> employees, List<String> roles,
                          Map<String,String> demoLogins) {}

    private final AccountService accounts;
    private final AccountSessions sessions;

    public AccountController(AccountService accounts, AccountSessions sessions) {
        this.accounts = accounts;
        this.sessions = sessions;
    }

    private Result<Profile> profile(Actor actor) {
        var owner = actor != null && "company".equals(actor.type());
        List<AccountView> staff = owner && !actor.initial()
                ? accounts.employees(actor).stream().map(AccountView::from).toList() : List.of();
        return Result.success(new Profile(AccountView.from(actor), staff, owner ? accounts.roles(actor) : List.of(),
                accounts.bootstrap().demoLogins()));
    }

    private ResponseEntity<Result<Profile>> replace(String previous, Actor actor) {
        var body = profile(actor);
        if (actor == null) sessions.logout(previous);
        String token = actor == null ? "" : sessions.issue(previous, actor);
        var cookie = ResponseCookie.from(COOKIE, token).path("/").httpOnly(true)
                .sameSite("Strict").maxAge(actor == null ? 0 : -1).build();
        var response = ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie.toString());
        // A pre-upgrade API-only cookie would otherwise shadow the new session on API requests.
        if (previous != null) {
            var legacy = ResponseCookie.from(COOKIE, "").path("/api/v1").httpOnly(true)
                    .sameSite("Strict").maxAge(0).build();
            response.header(HttpHeaders.SET_COOKIE, legacy.toString());
        }
        return response.body(body);
    }

    @GetMapping
    public Result<Profile> get(@CookieValue(value=COOKIE, required=false) String token) {
        return profile(sessions.find(token));
    }

    @PostMapping(value="/demo-pin", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<String> demoPin(@RequestBody DemoSelection request) {
        String alias = request.account();
        return Result.success(accounts.bootstrap().demoPin(accounts.canonicalLogin(alias), alias));
    }

    @PostMapping(value="/login", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Result<Profile>> login(@CookieValue(value=COOKIE, required=false) String token,
                                                 @RequestBody Credentials request) {
        String account = accounts.canonicalLogin(request.account());
        Actor actor = sessions.attempt(account, () -> accounts.login(account, request.password()));
        return replace(token, actor);
    }

    @PostMapping(value="/logout", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Result<Profile>> logout(@CookieValue(value=COOKIE, required=false) String token) {
        return replace(token, null);
    }

    @PostMapping(value="/update", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Result<Profile>> update(@RequestAttribute(ACTOR) Actor actor, @CookieValue(COOKIE) String token,
                                                  @RequestBody Update request) {
        Actor changed = sessions.attempt(actor.account(), () ->
                accounts.update(actor, request.currentPassword(), request.account(), request.password()));
        if ("platform".equals(changed.type()) && actor.initial()) sessions.refreshPlatformLogins();
        return replace(token, changed);
    }

    @PostMapping(value="/employees", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Profile> employee(@RequestAttribute(ACTOR) Actor actor, @RequestBody Employee request) {
        accounts.addEmployee(actor, request.account(), request.name(), request.phone(), request.role(), request.password());
        return profile(actor);
    }
}
