package cn.waste.bootstrap;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.application.BootstrapPasswords;
import cn.waste.regulation.interfaces.controller.AccountController;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.WebUtils;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    private static final String ACTION = "/api/v1/action";
    private static final String[] PUBLIC_COMMANDS = {"/api/v1/account/login", "/api/v1/account/logout", "/api/v1/account/driver-login",
            "/api/v1/account/sms", "/api/v1/account/register", "/api/v1/account/recover", "/api/v1/account/progress"};
    private static final String[] PUBLIC_QUERIES = {"/api/v1/health", "/api/v1/account", "/api/v1/account/zones"};
    private static final String[] COMMANDS = {ACTION, "/api/v1/account/update", "/api/v1/account/employees",
            "/api/v1/account/review", "/api/v1/driver/qualification"};
    private static final String[] QUERIES = {"/api/v1/state", "/api/v1/file/*", "/api/v1/trace",
            "/api/v1/models/forecast", "/api/v1/models/dispatch", "/api/v1/account/registrations",
            "/api/v1/account/registration-file/*/*", "/api/v1/driver/qualification/*/*"};
    // Each local window has its own host-only session cookie. Keep the origin check exact.
    private static final Pattern HOST = Pattern.compile("(?i)(?:127\\.0\\.0\\.1|(?:(?:desk[1-4]|driver)\\.)?localhost)(?::\\d{1,5})?");
    private static final Pattern ORIGIN = Pattern.compile("(?i)https?://" + HOST.pattern());

    @Bean
    SecurityFilterChain localApi(HttpSecurity http, ObjectMapper json, AccountSessions sessions,
                                 BootstrapPasswords passwords) {
        // Authenticate before MVC binds request fields. Only a server-resolved actor reaches business handlers.
        AuthorizationManager<RequestAuthorizationContext> signedIn = (auth, context) -> {
            var request = context.getRequest();
            var cookie = WebUtils.getCookie(request, AccountController.COOKIE);
            var actor = cookie == null ? null : sessions.find(cookie.getValue());
            if (actor != null) request.setAttribute(AccountController.ACTOR, actor);
            return new AuthorizationDecision(actor != null);
        };
        http.authorizeHttpRequests(rules -> rules
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.GET, PUBLIC_QUERIES).permitAll()
                .requestMatchers(HttpMethod.HEAD, PUBLIC_QUERIES).permitAll()
                .requestMatchers(HttpMethod.POST, PUBLIC_COMMANDS).permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/account/demo-pin", "/api/v1/account/workspace-login").access((auth, context) ->
                        new AuthorizationDecision(!passwords.demoLogins().isEmpty()
                                && context.getRequest().getHeader("Origin") != null))
                .requestMatchers(HttpMethod.GET, QUERIES).access(signedIn)
                .requestMatchers(HttpMethod.HEAD, QUERIES).access(signedIn)
                .requestMatchers(HttpMethod.POST, COMMANDS).access(signedIn)
                .requestMatchers(HttpMethod.GET, PreviewController.ROUTES).permitAll()
                .requestMatchers(HttpMethod.HEAD, PreviewController.ROUTES).permitAll()
                .anyRequest().denyAll())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .requestCache(cache -> cache.disable())
            .csrf(csrf -> csrf.ignoringRequestMatchers("/api/v1/**"))
            .addFilterBefore(new LocalGuard(json), AuthorizationFilter.class)
            .exceptionHandling(errors -> errors
                .accessDeniedHandler((req, res, ex) -> deny(req, res, json))
                .authenticationEntryPoint((req, res, ex) -> deny(req, res, json)));
        return http.build();
    }

    private static void deny(HttpServletRequest req, HttpServletResponse res, ObjectMapper json) throws IOException {
        String path = req.getServletPath();
        boolean write = java.util.Arrays.asList(COMMANDS).contains(path) || java.util.Arrays.asList(PUBLIC_COMMANDS).contains(path);
        if (write || java.util.Arrays.asList(QUERIES).contains(path) || java.util.Arrays.asList(PUBLIC_QUERIES).contains(path)
                || path.startsWith("/api/v1/file/") || path.startsWith("/api/v1/account/registration-file/")) {
            if (write ? "POST".equals(req.getMethod()) : "GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod())) {
                error(res, json, 401, "UNAUTHENTICATED", "请先登录，或重新登录已过期的账号");
                return;
            }
            res.setHeader("Allow", write ? "POST" : "GET, HEAD");
            error(res, json, 405, "METHOD_NOT_ALLOWED", "请求方法不正确");
        } else {
            error(res, json, 403, "ACCESS_DENIED", "未开放此路径");
        }
    }

    private static void error(HttpServletResponse res, ObjectMapper json, int status, String code, String message)
            throws IOException {
        res.setStatus(status);
        res.setContentType("application/json;charset=UTF-8");
        json.writeValue(res.getOutputStream(), Result.failure(code, message));
    }

    /** Cookie-backed operations only accept JSON and same-origin browser requests. */
    private static final class LocalGuard extends OncePerRequestFilter {
        private final ObjectMapper json;
        LocalGuard(ObjectMapper json) { this.json = json; }

        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            String origin = req.getHeader("Origin");
            String host = req.getHeader("Host");
            if (host == null || !HOST.matcher(host).matches() ||
                    (origin != null && (!ORIGIN.matcher(origin).matches() || !origin.equalsIgnoreCase("http://" + host)))) {
                error(res, json, 403, "ACCESS_DENIED", "仅支持本机预览");
                return;
            }
            if (req.getServletPath().startsWith("/api/v1/")) res.setHeader("Cache-Control", "no-store");
            if ("POST".equals(req.getMethod())) {
                String site = req.getHeader("Sec-Fetch-Site");
                if (site != null && !"same-origin".equals(site)) {
                    error(res, json, 403, "ACCESS_DENIED", "仅允许同源操作");
                    return;
                }
                long size = req.getContentLengthLong();
                long maxSize=switch (req.getServletPath()) {
                    case ACTION -> 1_500_000;
                    case "/api/v1/driver/qualification" -> 4_210_000;
                    // Two base64-encoded originals of up to 1 MiB each plus the registration fields.
                    case "/api/v1/account/register","/api/v1/account/progress" -> 2_810_000;
                    default -> 8192;
                };
                if (size <= 0 || size > maxSize) {
                    error(res, json, 413, "PAYLOAD_TOO_LARGE", "请求长度不符合要求");
                    return;
                }
            }
            chain.doFilter(req, res);
        }
    }
}
