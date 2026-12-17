package cn.waste.bootstrap;

import cn.waste.contracts.api.Result;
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
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
    private static final String ACTION = "/api/v1/action";
    private static final String[] QUERIES = {"/api/v1/state", "/api/v1/health", "/api/v1/file/*"};
    private static final Pattern HOST = Pattern.compile("(?i)(?:127\\.0\\.0\\.1|localhost)(?::\\d{1,5})?");
    private static final Pattern ORIGIN = Pattern.compile("(?i)https?://" + HOST.pattern());

    @Bean
    SecurityFilterChain localApi(HttpSecurity http, ObjectMapper json) {
        http.authorizeHttpRequests(rules -> rules
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.GET, QUERIES).permitAll()
                .requestMatchers(HttpMethod.HEAD, QUERIES).permitAll()
                .requestMatchers(HttpMethod.POST, ACTION).permitAll()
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
        if (path.equals(ACTION) || path.equals(QUERIES[0]) || path.equals(QUERIES[1]) || path.startsWith("/api/v1/file/")) {
            res.setHeader("Allow", path.equals(ACTION) ? "POST" : "GET, HEAD");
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

    /** No ambient credentials. Vite and same-origin preview may use different loopback ports. */
    private static final class LocalGuard extends OncePerRequestFilter {
        private final ObjectMapper json;
        LocalGuard(ObjectMapper json) { this.json = json; }

        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            String origin = req.getHeader("Origin");
            String host = req.getHeader("Host");
            if (host == null || !HOST.matcher(host).matches() ||
                    (origin != null && !ORIGIN.matcher(origin).matches())) {
                error(res, json, 403, "ACCESS_DENIED", "仅支持本机预览");
                return;
            }
            if ("POST".equals(req.getMethod()) && ACTION.equals(req.getServletPath())) {
                long size = req.getContentLengthLong();
                if (size <= 0 || size > 1500000) {
                    error(res, json, 413, "PAYLOAD_TOO_LARGE", "请求长度不符合要求");
                    return;
                }
            }
            chain.doFilter(req, res);
        }
    }
}
