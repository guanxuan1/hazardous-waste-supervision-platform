package cn.waste.bootstrap;

import cn.waste.regulation.application.BootstrapPasswords;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.infrastructure.persistence.SqliteRegistry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.security.SecureRandom;
import java.util.*;

/** Local distribution of platform credentials. Only the four original demo fixtures have public defaults. */
final class LocalInitialPasswords implements BootstrapPasswords {
    private final SecureRandom random = new SecureRandom();
    private final SqliteRegistry repository;
    private final Path file;
    private final Path staffFile;
    private final boolean mobile;
    private final boolean bundledCrew;
    private static final Map<String,String> DESKS = Map.of(
            "desk1.localhost", "demo01", "desk2.localhost", "demo05",
            "desk3.localhost", "demo02");
    private static final Map<String,String> WEST = Map.of("dg-west-dispatch", "调度员", "dg-west-driver", "驾驶员");
    private final Map<String,String> passwords = new LinkedHashMap<>();
    private final Map<String,Map<String,Object>> samples = new HashMap<>();
    private volatile Map<String,String> names = Map.of();
    private volatile Map<String,String> loginNames = Map.of();
    private record DemoEnd(String name, String password) {}
    private static final Map<String,DemoEnd> ENDS = Map.of(
            "demo01", new DemoEnd("产废企业端", "12345601"),
            "demo05", new DemoEnd("处置企业端", "12345605"),
            "demo02", new DemoEnd("环境局端", "12345602"),
            "demo08", new DemoEnd("产业中心端", "12345608"));

    private static final Map<String,String> SHORT_NAMES = Map.ofEntries(
            Map.entry("demo01","产废"), Map.entry("demo05","处置"), Map.entry("demo04","司机"),
            Map.entry("demo02","分局"), Map.entry("demo08","中心"), Map.entry("demo03","调度"),
            Map.entry("demo06","核查"), Map.entry("demo07","复核"), Map.entry("demo09","核查二"),
            Map.entry("demo00","管理员"), Map.entry("demo10","西部审批"), Map.entry("demo11","北部审批"));

    LocalInitialPasswords(SqliteRegistry repository, Path directory, String instance, boolean localDemo, boolean mobile) {
        this.mobile = mobile;
        Path reference = directory.resolve("workspace-" + instance.substring(0, 12) + ".path");
        this.staffFile = localDemo ? staffFile(directory, reference) : null;
        this.repository = repository;
        this.file = directory.resolve("platform-" + instance.substring(0, 12) + ".txt");
        if (localDemo) {
            for (var user : repository.demoUsers()) {
                samples.put((String) user.get("account"), user);
            }
        }
        // Only the D-1 fixture pairs the receiver with the platform driver. An explicit
        // staff binding takes precedence, even if its private file is temporarily missing.
        bundledCrew = localDemo && Files.notExists(reference, LinkOption.NOFOLLOW_LINKS)
                && samples.getOrDefault("demo04", Map.of()).get("company") instanceof String center
                && !center.isBlank() && center.equals(samples.getOrDefault("demo05", Map.of()).get("company"));
        refresh();
        if (mobile && bundledCrew && names.containsKey("demo01") && names.containsKey("demo05"))
            repository.installDriverSample(bundledActor("demo03"), bundledActor("demo04"));
    }

    // Match the whole original fixture. A new, renamed or reassigned position never inherits a demo PIN.
    private static String label(String account) {
        return switch (account) {
            case "demo01" -> "产废企业-经办";
            case "demo05" -> "处置企业-处置";
            case "demo04" -> "处置企业-司机";
            case "demo02" -> "环境分局-审批";
            case "demo08" -> "产业中心-运维";
            case "demo03" -> "产业中心-调度";
            case "demo06" -> "环境分局-核查";
            case "demo07" -> "环境分局-复核";
            case "demo00" -> "产业中心-管理员";
            case "demo09" -> "环境分局-核查二";
            case "demo10" -> "环境分局-西部审批";
            case "demo11" -> "环境分局-北部审批";
            default -> null;
        };
    }

    @Override public Map<String,String> demoLogins() { return names; }

    @Override public Map<String,String> loginAliases() { return loginNames; }

    @Override public String demoDefault(String account, String alias) {
        return alias != null && alias.equals(names.get(account)) ? ENDS.get(account).password() : null;
    }

    // Opt in per database using a path relative to the private local directory.
    private static Path staffFile(Path directory, Path reference) {
        if (!Files.isRegularFile(reference, LinkOption.NOFOLLOW_LINKS)) return null;
        try {
            Path relative = Path.of(Files.readString(reference).strip());
            if (relative.isAbsolute() || relative.getNameCount() != 2 || relative.startsWith("..")
                    || !relative.endsWith("西部测试账号.txt")) return null;
            Path source = directory.resolve(relative).toRealPath();
            return source.startsWith(directory.toRealPath()) && Files.isRegularFile(source) ? source : null;
        } catch (IOException | InvalidPathException ex) {
            return null;
        }
    }

    @Override public Map<String,String> workspaceAccounts() {
        var enabled = new TreeMap<String,String>();
        DESKS.forEach((host, account) -> {
            if (names.containsKey(account)) enabled.put(host, account);
        });
        if (bundledCrew) {
            if (bundledActor("demo03") != null) enabled.put("desk4.localhost", "demo03");
        } else if (names.containsKey("demo08")) {
            enabled.put("desk4.localhost", "demo08");
        }
        if (!enabled.isEmpty()) {
            Actor driver = workspaceDriver();
            if (driver != null) enabled.put("driver.localhost", driver.account());
        }
        return enabled;
    }

    // refresh() retains the alias only for the complete, unmodified seed row.
    // These two accounts use their private first-login secret, never a public demo PIN.
    private boolean matchesSample(String account, Actor actor) {
        return actor != null && actor.initial() && "platform".equals(actor.type())
                && account.equals(actor.account()) && account.equals(loginNames.get(label(account)))
                && actor.id().equals(samples.get(account).get("id")) && initial(account) != null;
    }

    private Actor bundledActor(String account) {
        if (!bundledCrew) return null;
        var entry = repository.findLogin(account);
        return entry != null && matchesSample(account, entry.actor()) ? entry.actor() : null;
    }

    @Override public boolean workspaceDispatcher(Actor operator) {
        return bundledCrew && matchesSample("demo03", operator);
    }

    // The local operations account can use this dispatch position, never open it as a separate desk.
    @Override public String dispatchAccount(Actor operator) {
        return staffFile != null && names.containsKey("demo08") && "demo08".equals(operator.account())
                && "platform".equals(operator.type()) && "运维员".equals(operator.role())
                && westEmployee("dg-west-dispatch") ? "dg-west-dispatch" : null;
    }

    @Override public Actor workspaceDriver() {
        if (!mobile) return null;
        if (bundledCrew) return bundledActor("demo04");
        if (staffFile == null || !Files.isRegularFile(staffFile)) return null;
        return westActor("dg-west-driver");
    }

    private boolean westEmployee(String account) { return westActor(account) != null; }

    private Actor westActor(String account) {
        var entry = repository.findLogin(account);
        if (entry == null) return null;
        var actor = entry.actor();
        return "employee".equals(actor.type()) && account.equals(actor.account()) && !actor.initial()
                && "东莞西部处理中心（模拟）".equals(actor.company()) && actor.role().equals(WEST.get(account)) ? actor : null;
    }

    @Override public String workspacePassword(String account) {
        if (ENDS.containsKey(account)) return demoDefault(account, names.get(account));
        if ("demo03".equals(account) || "demo04".equals(account))
            return bundledActor(account) == null ? null : initial(account);
        if (staffFile == null || !WEST.containsKey(account) || !westEmployee(account)) return null;
        try (var lines = Files.lines(staffFile)) {
            String prefix = WEST.get(account) + "\t" + account + "\t";
            return lines.filter(line -> line.startsWith(prefix)).map(line -> line.substring(prefix.length()))
                    .filter(value -> !value.isBlank()).findFirst().orElse(null);
        } catch (IOException | java.io.UncheckedIOException ex) {
            return null;
        }
    }

    private String generate() {
        byte[] bytes = new byte[15];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Override public synchronized void refresh() {
        var configured = repository.configuredPlatforms();
        var active = new LinkedHashMap<String,String>();
        var aliases = new LinkedHashMap<String,String>();
        var logins = new LinkedHashMap<String,String>();
        for (var user : repository.read().data().get("users")) {
            String account = (String) user.get("account");
            if (!"启用".equals(user.get("status"))) continue;
            String previous = user.equals(samples.get(account)) ? label(account) : null;
            if (previous != null) {
                logins.put(previous, account);
                String shortName = SHORT_NAMES.get(account);
                if (shortName != null) logins.put(shortName, account);
            }
            DemoEnd end = previous != null ? ENDS.get(account) : null;
            if (end != null) {
                aliases.put(account, end.name());
                logins.put(end.name(), account);
            }
            if (!configured.contains(account)) {
                String current = passwords.get(account);
                if (end != null) current = end.password();
                else if (current == null || names.containsKey(account)) current = generate();
                active.put(account, current);
            }
        }
        if (active.equals(passwords) && !active.isEmpty() && aliases.equals(names) && logins.equals(loginNames)) return;
        var text = new StringBuilder("本机平台岗位临时口令（仅供管理员分发）\n启动后重新生成。请首次登录后修改，改密后临时口令立即失效。\n\n账号\t临时口令\n");
        if (!aliases.isEmpty()) {
            text = new StringBuilder("东莞本机演示登录（仅供管理员分发）\n四个演示端使用固定示例密码，其他临时口令随服务重启更新。已改密账号请使用自己的密码。\n\n原编号\t初始密码\t演示端\n");
        }
        for (var entry : active.entrySet()) {
            String account = entry.getKey();
            text.append(account.replaceAll("[\\p{Cntrl}]", "")).append('\t').append(entry.getValue());
            if (aliases.containsKey(account)) text.append('\t').append(aliases.get(account));
            text.append('\n');
        }
        try {
            Files.createDirectories(file.getParent());
            Path scratch = Files.createTempFile(file.getParent(), "platform-", ".tmp");
            try {
                var acl = Files.getFileAttributeView(scratch, AclFileAttributeView.class);
                if (acl != null) {
                    acl.setAcl(List.of(AclEntry.newBuilder().setType(AclEntryType.ALLOW).setPrincipal(acl.getOwner())
                            .setPermissions(EnumSet.allOf(AclEntryPermission.class)).build()));
                } else {
                    Files.setPosixFilePermissions(scratch, PosixFilePermissions.fromString("rw-------"));
                }
                Files.writeString(scratch, text, StandardCharsets.UTF_8);
                Files.move(scratch, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(scratch);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("无法创建本机管理员专用的临时口令文件", ex);
        }
        passwords.clear();
        passwords.putAll(active);
        loginNames = Collections.unmodifiableMap(logins);
        names = Collections.unmodifiableMap(aliases);
    }

    @Override public synchronized String initial(String account) {
        return passwords.get(account);
    }
}
