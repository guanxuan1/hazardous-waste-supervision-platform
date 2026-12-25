package cn.waste.bootstrap;

import cn.waste.regulation.application.BootstrapPasswords;
import cn.waste.regulation.infrastructure.persistence.SqliteRegistry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.security.SecureRandom;
import java.util.*;

/** Local distribution of platform credentials. Only active local sample PINs support autofill. */
final class LocalInitialPasswords implements BootstrapPasswords {
    private final SecureRandom random = new SecureRandom();
    private final SqliteRegistry repository;
    private final Path file;
    private final Map<String,String> passwords = new LinkedHashMap<>();
    private final Map<String,Map<String,Object>> samples = new HashMap<>();
    private volatile Map<String,String> names = Map.of();
    private volatile Map<String,String> loginNames = Map.of();
    // Only these four fixtures participate in the local end selector. No admin shortcut.
    private static final Map<String,String> ENDS = Map.of(
            "demo01","产废企业端", "demo05","处置企业端", "demo02","环境分局端", "demo08","产业中心端");

    LocalInitialPasswords(SqliteRegistry repository, Path directory, String instance, boolean localDemo) {
        this.repository = repository;
        this.file = directory.resolve("platform-" + instance.substring(0, 12) + ".txt");
        if (localDemo) {
            for (var user : repository.demoUsers()) {
                samples.put((String) user.get("account"), user);
            }
        }
        refresh();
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

    @Override public synchronized String demoPin(String account, String alias) {
        // Both maps are refreshed together. Configured passwords are never held here.
        return alias != null && alias.equals(names.get(account)) ? passwords.get(account) : null;
    }

    private String generatePin(Set<String> used) {
        String pin;
        do {
            pin = Integer.toString(100000 + random.nextInt(900000));
        } while (!used.add(pin));
        return pin;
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
        var used = new HashSet<>(passwords.values());
        for (var user : repository.read().data().get("users")) {
            String account = (String) user.get("account");
            if (!"启用".equals(user.get("status"))) continue;
            String previous = user.equals(samples.get(account)) ? label(account) : null;
            if (previous != null) logins.put(previous, account);
            String alias = previous != null ? ENDS.get(account) : null;
            if (alias != null) {
                aliases.put(account, alias);
                logins.put(alias, account);
            }
            if (!configured.contains(account)) {
                String current = passwords.get(account);
                if (current == null || !Objects.equals(alias, names.get(account))) {
                    current = alias == null ? generate() : generatePin(used);
                }
                active.put(account, current);
            }
        }
        if (active.equals(passwords) && !active.isEmpty() && aliases.equals(names) && logins.equals(loginNames)) return;
        var text = new StringBuilder("本机平台岗位临时口令（仅供管理员分发）\n启动后重新生成。请首次登录后修改，改密后临时口令立即失效。\n\n账号\t临时口令\n");
        if (!aliases.isEmpty()) {
            text = new StringBuilder("东莞本机演示登录（仅供管理员分发）\n未改密的临时密码随服务重启更新。已改密账号请使用自己的密码。\n\n原编号\t临时密码\t登录账号\n");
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
