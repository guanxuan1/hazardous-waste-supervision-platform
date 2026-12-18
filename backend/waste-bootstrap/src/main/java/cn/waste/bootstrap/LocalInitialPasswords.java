package cn.waste.bootstrap;

import cn.waste.regulation.application.BootstrapPasswords;
import cn.waste.regulation.infrastructure.persistence.SqliteRegistry;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.security.SecureRandom;
import java.util.*;

/** Local distribution of one-time platform credentials. No secrets in the site, database seed or logs. */
final class LocalInitialPasswords implements BootstrapPasswords {
    private final SecureRandom random = new SecureRandom();
    private final SqliteRegistry repository;
    private final Path file;
    private final Map<String,String> passwords = new LinkedHashMap<>();

    LocalInitialPasswords(SqliteRegistry repository, Path directory, String instance) {
        this.repository = repository;
        this.file = directory.resolve("platform-" + instance.substring(0, 12) + ".txt");
        refresh();
    }

    private String generate() {
        byte[] bytes = new byte[15];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    @Override public synchronized void refresh() {
        var configured = repository.configuredPlatforms();
        var active = new LinkedHashMap<String,String>();
        for (var user : repository.read().data().get("users")) {
            String account = (String) user.get("account");
            if ("启用".equals(user.get("status")) && !configured.contains(account)) {
                active.put(account, passwords.containsKey(account) ? passwords.get(account) : generate());
            }
        }
        if (active.equals(passwords) && !active.isEmpty()) return;
        var text = new StringBuilder("本机平台岗位临时口令（仅供管理员分发）\n启动后重新生成。请首次登录后修改，改密后临时口令立即失效。\n\n账号\t临时口令\n");
        active.forEach((a, secret) -> text.append(a.replaceAll("[\\p{Cntrl}]", "")).append('\t').append(secret).append('\n'));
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
    }

    @Override public synchronized String initial(String account) {
        return passwords.get(account);
    }
}
