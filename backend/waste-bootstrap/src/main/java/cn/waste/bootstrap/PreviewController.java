package cn.waste.bootstrap;

import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.domain.RuleViolation;
import cn.waste.regulation.interfaces.controller.AccountController;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.env.Environment;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

/** Serve built front ends only. The mobile window uses the regular same-origin session. */
@RestController
final class PreviewController {
    static final String[] ROUTES = {"/driver/", "/", "/index.html", "/app.html", "/assets/**", "/ims", "/ims/",
            "/ims/index.html", "/ims/assets/**", "/ims/lucide-LICENSE.txt"};
    private static final Map<String,String> TYPES = Map.ofEntries(
            Map.entry("js", "text/javascript;charset=UTF-8"), Map.entry("css", "text/css;charset=UTF-8"),
            Map.entry("svg","image/svg+xml"), Map.entry("png","image/png"), Map.entry("webp","image/webp"),
            Map.entry("jpg","image/jpeg"), Map.entry("woff2","font/woff2"), Map.entry("avif","image/avif"),
            Map.entry("raw","application/octet-stream"), Map.entry("html","text/html;charset=UTF-8"),
            Map.entry("txt","text/plain;charset=UTF-8"),
            Map.entry("xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
    private final Path portal;
    private final Path ims;
    private final AccountSessions sessions;

    PreviewController(Environment env, WasteApplication.Settings settings, AccountSessions sessions) throws IOException {
        this.sessions = sessions;
        portal = distribution(env.getProperty("waste.portal"), settings);
        ims = distribution(env.getProperty("waste.ims"), settings);
    }

    @GetMapping("/driver/")
    ResponseEntity<Resource> driverPreview(HttpServletRequest request) throws IOException {
        if (portal == null || !"driver.localhost".equalsIgnoreCase(request.getServerName())) throw missing();
        // This shell handles sign-in itself. Task data stays behind the authenticated D-1 API.
        Path file = portal.resolve("driver/index.html");
        if (!Files.isRegularFile(file) || !file.toRealPath().startsWith(portal)) throw missing();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("Content-Type", TYPES.get("html")).body(new FileSystemResource(file));
    }

    private static Path distribution(String path, WasteApplication.Settings settings) throws IOException {
        if (path == null || path.isBlank()) return null;
        Path root = Path.of(path);
        if (!root.isAbsolute()) throw new IllegalArgumentException("静态预览须传入构建产物绝对路径");
        root = root.toRealPath();
        if (!Files.isRegularFile(root.resolve("index.html")) || !Files.isDirectory(root.resolve("assets"))
                || root.equals(settings.root()) || settings.db().startsWith(root)
                || Files.exists(root.resolve("pom.xml")) || Files.exists(root.resolve("package.json"))) {
            throw new IllegalArgumentException("静态预览只允许独立的前端构建目录");
        }
        return root;
    }

    private static RuleViolation missing() {
        return new RuleViolation(404, "未启用此预览或找不到页面资源");
    }

    @GetMapping({"/", "/index.html", "/app.html", "/assets/**", "/ims", "/ims/",
            "/ims/index.html", "/ims/assets/**", "/ims/lucide-LICENSE.txt"})
    ResponseEntity<Resource> preview(HttpServletRequest request,
            @CookieValue(value=AccountController.COOKIE, required=false) String token) throws IOException {
        String path = request.getServletPath();
        boolean workspace = path.equals("/ims") || path.startsWith("/ims/");
        Path root = workspace ? ims : portal;
        if (root == null) throw missing();
        if (path.equals("/ims") || path.equals("/ims/") || path.equals("/ims/index.html") || path.equals("/app.html")) {
            if (sessions.find(token) == null)
                return ResponseEntity.status(302).cacheControl(CacheControl.noStore()).header("Location", "/#login").build();
            if (path.equals("/ims"))
                return ResponseEntity.status(302).cacheControl(CacheControl.noStore()).header("Location", "/ims/").build();
        }
        String relative = path.substring(workspace ? 5 : 1);
        if (relative.isEmpty()) relative = "index.html";
        if (!relative.matches("[A-Za-z0-9_./-]+") || relative.contains("..")) throw missing();
        String ext = relative.substring(relative.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        if (!TYPES.containsKey(ext)) throw missing();
        if (ext.equals("raw") && (workspace || !relative.matches("assets/active/(spine|chainlink|flower)[.]raw"))) throw missing();
        if (relative.startsWith("assets/") && (ext.equals("html") || ext.equals("txt"))) throw missing();
        Path file = root.resolve(relative).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file) || !file.toRealPath().startsWith(root)) throw missing();
        var response = ResponseEntity.ok().header("Content-Type", TYPES.get(ext));
        if (ext.equals("html")) response.cacheControl(CacheControl.noStore());
        return response.body(new FileSystemResource(file));
    }
}
