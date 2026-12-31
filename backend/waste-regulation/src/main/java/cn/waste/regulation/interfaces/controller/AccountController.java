package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.AccountService;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.application.RegistrationService;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.interfaces.dto.AccountView;
import java.util.List;
import static cn.waste.regulation.domain.Values.require;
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
                          Map<String,String> demoLogins, List<String> workspaceHosts) {}

    private final AccountService accounts;
    private final AccountSessions sessions;
    private final RegistrationService verification;

    public AccountController(AccountService accounts, AccountSessions sessions, RegistrationService verification) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.verification = verification;
    }

    private Result<Profile> profile(Actor actor) {
        var owner = actor != null && "company".equals(actor.type());
        List<AccountView> staff = owner && !actor.initial()
                ? accounts.employees(actor).stream().map(AccountView::from).toList() : List.of();
        return Result.success(new Profile(AccountView.from(actor), staff, owner ? accounts.roles(actor) : List.of(),
                accounts.bootstrap().demoLogins(), List.copyOf(accounts.bootstrap().workspaceAccounts().keySet())));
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
        return Result.success(accounts.demoPin(request.account()));
    }

    @PostMapping(value="/workspace-login", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Result<Profile>> workspaceLogin(@CookieValue(value=COOKIE, required=false) String token,
                                                         @RequestHeader("Host") String host,
                                                         @RequestBody(required=false) Map<String,Object> selection) {
        var local = accounts.bootstrap();
        String desk = host.split(":", 2)[0].toLowerCase(java.util.Locale.ROOT);
        String account = local.workspaceAccounts().get(desk);
        require(account != null, "本窗口未开通一键登录", 403);
        Actor current = sessions.find(token);
        boolean bureau = "desk3.localhost".equals(desk) && "demo02".equals(account);
        boolean patrol = bureau && Actor.demoGrid().equals(current);
        // Only the bureau position is selectable. The login account always comes from the local host mapping.
        Object position = selection == null ? null : selection.get("position");
        if (position != null) {
            require(bureau && current != null, "请先在环境局窗口登录演示岗位", 403);
            if ("grid".equals(position)) {
                require(account.equals(current.account()) && current.dongguanReviewer() && "审批员".equals(current.role()),
                        "仅环境局演示监管员可切换为网格员", 403);
                return replace(token, accounts.resolve(Actor.GRID_DEMO_ID, 1L));
            }
            require("regulator".equals(position) && patrol, "不能切换到该岗位", 403);
            // Returning to the bureau must pass the same credential checks as a fresh quick login.
        } else if (current != null) {
            require(account.equals(current.account()) || patrol, "该窗口已登录其他账号，请先退出后再试", 409);
            if (selection != null && selection.containsKey("ticket")) verification.verifyDriver(selection,current);
            return ResponseEntity.ok(profile(current));
        }
        String password = local.workspacePassword(account);
        require(password != null, "本机登录信息不可用，请手动登录", 403);
        Actor actor = sessions.attempt(account, () -> accounts.login(account, password));
        require(account.equals(actor.account()), "账号已变更，请手动登录", 403);
        if (selection != null && selection.containsKey("ticket")) verification.verifyDriver(selection,actor);
        return replace(token, actor);
    }

    @PostMapping(value="/driver-login", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Result<Profile>> driverLogin(@CookieValue(value=COOKIE, required=false) String token,
                                                       @RequestBody Map<String,Object> fields) {
        String account = accounts.canonicalLogin(fields.get("account") instanceof String s ? s : "");
        String password = fields.get("password") instanceof String s ? s : "";
        Actor actor = sessions.attempt(account, () -> accounts.login(account,password));
        verification.verifyDriver(fields,actor);
        return replace(token,actor);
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
