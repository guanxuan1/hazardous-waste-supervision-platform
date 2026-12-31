package cn.waste.bootstrap;

import cn.waste.regulation.application.command.ExecuteAction;
import cn.waste.regulation.application.AccountService;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.application.RegistrationService;
import cn.waste.regulation.interfaces.controller.RegistrationController;
import cn.waste.regulation.application.BootstrapPasswords;
import cn.waste.regulation.interfaces.controller.AccountController;
import cn.waste.regulation.application.query.ReadRegistry;
import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.repository.RegistryRepository;
import cn.waste.regulation.infrastructure.persistence.SqliteRegistry;
import cn.waste.regulation.interfaces.controller.RegistryController;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

@SpringBootApplication(exclude=UserDetailsServiceAutoConfiguration.class)
public class WasteApplication {
    public static void main(String[] args) {
        SpringApplication.run(WasteApplication.class, args);
    }

    record Settings(Path root, Path db) {}

    @Bean
    Settings configuration(Environment env) {
        String host = env.getProperty("server.address", "127.0.0.1");
        boolean container = env.getProperty("waste.container", Boolean.class, false);
        if (!"127.0.0.1".equals(host) && !(container && "0.0.0.0".equals(host))) {
            throw new IllegalArgumentException("本机演示仅可监听 127.0.0.1，容器模式须单独启用");
        }
        Path cwd = Path.of("").toAbsolutePath().normalize();
        Path root = cwd;
        if (Files.isDirectory(cwd.resolve("waste-bootstrap"))) root = cwd.getParent();
        else if (cwd.getFileName() != null && cwd.getFileName().toString().equals("waste-bootstrap")) {
            root = cwd.getParent().getParent();
        }
        Path file = Path.of(env.getProperty("waste.db", root.resolve("data/preview-dongguan.sqlite3").toString()));
        return new Settings(root, file.toAbsolutePath().normalize());
    }

    @Bean
    SqliteRegistry repository(Settings settings, ObjectMapper mapper, Environment env) {
        return new SqliteRegistry(settings.db(), mapper, localDemo(env));
    }

    @Bean
    ReadRegistry registryQuery(RegistryRepository repository) {
        return new ReadRegistry(repository);
    }

    @Bean
    ExecuteAction executeAction(RegistryRepository repository, Environment env) {
        return new ExecuteAction(repository, localDemo(env));
    }

    private static String instance(Settings settings) {
        String identity = settings.root() + "\n" + settings.db();
        return Evidence.sha256(identity.getBytes(StandardCharsets.UTF_8));
    }

    @Bean
    BootstrapPasswords initialPasswords(SqliteRegistry repository, Settings settings, Environment env) {
        String base = System.getenv().getOrDefault("LOCALAPPDATA", System.getProperty("user.home"));
        Path dir = Path.of(env.getProperty("waste.initial-dir", Path.of(base, "WasteSupervision").toString()));
        String portal = env.getProperty("waste.portal", "");
        boolean mobile = (!portal.isBlank() && Files.isRegularFile(Path.of(portal, "driver", "index.html")))
                || !env.getProperty("waste.driver", "").isBlank();
        return new LocalInitialPasswords(repository, dir, instance(settings), localDemo(env), mobile);
    }

    private static boolean localDemo(Environment env) {
        return env.getProperty("waste.demo-logins", Boolean.class, false)
                && "dongguan".equals(System.getenv("WASTE_SCENARIO"))
                && "127.0.0.1".equals(env.getProperty("server.address", "127.0.0.1"))
                && !env.getProperty("waste.container", Boolean.class, false);
    }

    @Bean
    AccountService accounts(SqliteRegistry repository, BootstrapPasswords passwords) {
        return new AccountService(repository, passwords);
    }

    @Bean
    AccountSessions sessions(AccountService accounts) {
        return new AccountSessions(accounts);
    }

    @Bean
    RegistrationService verification(SqliteRegistry repository) {
        return new RegistrationService(repository);
    }

    @Bean
    AccountController accountController(AccountService accounts, AccountSessions sessions, RegistrationService verification) {
        return new AccountController(accounts, sessions, verification);
    }

    @Bean
    RegistrationController registrationController(RegistrationService verification, AccountSessions sessions) {
        return new RegistrationController(verification, sessions);
    }

    @Bean
    RegistryController registryController(ReadRegistry read, ExecuteAction execute, Settings settings, AccountSessions sessions) {
        return new RegistryController(read, execute, instance(settings), sessions);
    }
}
