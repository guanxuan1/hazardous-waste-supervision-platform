package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import java.util.function.Function;

import static cn.waste.regulation.domain.Values.*;
import static cn.waste.regulation.domain.model.LoginAccount.*;

/** Uses the registry's current transaction. No authentication fields are stored in the business JSON. */
final class SqliteAccounts {
    private static final TypeReference<Map<String,Object>> ROW = new TypeReference<>() {};
    private static final String SELECT = """
            SELECT a.*, r.body FROM auth_accounts a JOIN records r ON r.id=a.source_id
            WHERE a.status='启用' AND
                ((a.type='platform' AND r.kind='users') OR (a.type IN ('company','employee') AND r.kind='companies'))
            """;
    private final Connection db;
    private final ObjectMapper json;

    private final List<Map<String,Object>> demoReviewers;

    SqliteAccounts(Connection db, ObjectMapper json, List<Map<String,Object>> demoReviewers) {
        this.demoReviewers = demoReviewers;
        this.db = db;
        this.json = json;
    }

    void initialize() throws SQLException {
        try (var stmt = db.createStatement()) {
            stmt.execute("""
                CREATE TABLE IF NOT EXISTS auth_accounts (
                    id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
                    type TEXT NOT NULL CHECK(type IN ('platform','company','employee')),
                    account TEXT NOT NULL, login_key TEXT NOT NULL UNIQUE, custom_name INTEGER NOT NULL DEFAULT 0,
                    employee_name TEXT, employee_phone TEXT, employee_role TEXT,
                    status TEXT NOT NULL DEFAULT '启用', revision INTEGER NOT NULL DEFAULT 1,
                    initial INTEGER NOT NULL DEFAULT 1, password_hash TEXT,
                    CHECK(initial=1 OR password_hash IS NOT NULL),
                    CHECK(type<>'employee' OR (employee_name IS NOT NULL AND employee_phone IS NOT NULL
                         AND employee_role IS NOT NULL AND password_hash IS NOT NULL)))
                """);
            stmt.execute("CREATE INDEX IF NOT EXISTS auth_accounts_source ON auth_accounts(source_id)");
            stmt.execute("""
                CREATE TABLE IF NOT EXISTS auth_audit (
                    id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    operator_id TEXT NOT NULL, target_id TEXT NOT NULL, action TEXT NOT NULL,
                    revision INTEGER NOT NULL)
                """);
            // Upgrade an existing registry without touching records, counters or users' chosen passwords.
            try (var rows = stmt.executeQuery("""
                    SELECT kind,body FROM records r WHERE kind IN ('companies','users') AND
                        NOT EXISTS (SELECT 1 FROM auth_accounts WHERE id=r.id)
                    """)) {
                while (rows.next()) synchronize(rows.getString("kind"), json.readValue(rows.getString("body"), ROW), false);
            }
        }
    }

    void synchronize(String kind, Map<String,Object> row, boolean existed) throws SQLException {
        String sourceId = text(row.get("id"));
        boolean platform = kind.equals("users");
        String account = text(row.get(platform ? "account" : "name"));
        String loginKey = key(account);
        require(!loginKey.isBlank() && !loginKey.equals("system"), "登录账号不可为空或使用系统保留名称");
        if (!existed) {
            try (var insert = db.prepareStatement("""
                    INSERT INTO auth_accounts(id,source_id,type,account,login_key) VALUES(?,?,?,?,?)
                    """)) {
                insert.setString(1, sourceId);
                insert.setString(2, sourceId);
                insert.setString(3, platform ? "platform" : "company");
                insert.setString(4, account);
                insert.setString(5, loginKey);
                insert.executeUpdate();
            }
            return;
        }
        // Invalidate outstanding sessions for the source and its employees, even across disable/re-enable.
        try (var update = db.prepareStatement("""
                UPDATE auth_accounts SET revision=revision+1,
                account=CASE WHEN id=source_id AND custom_name=0 THEN ? ELSE account END,
                login_key=CASE WHEN id=source_id AND custom_name=0 THEN ? ELSE login_key END
                WHERE source_id=?
                """)) {
            update.setString(1, account);
            update.setString(2, loginKey);
            update.setString(3, sourceId);
            update.executeUpdate();
        }
    }

    // Legacy platform positions reference their enterprise by name, so invalidate against the old record.
    void invalidatePositions(String companyId) throws SQLException {
        try (var update = db.prepareStatement("""
                UPDATE auth_accounts SET revision=revision+1 WHERE type='platform' AND source_id IN (
                    SELECT u.id FROM records u JOIN records c
                    ON json_extract(u.body,'$.company')=json_extract(c.body,'$.name')
                    WHERE c.id=? AND u.kind='users' AND json_extract(u.body,'$.role') IN ('企业经办人','处置员','驾驶员','调度员'))
                """)) {
            update.setString(1, companyId);
            update.executeUpdate();
        }
    }

    void checkDeletion(String companyId) throws SQLException {
        try (var q = db.prepareStatement("SELECT 1 FROM auth_accounts WHERE source_id=? AND type='employee' LIMIT 1")) {
            q.setString(1, companyId);
            try (var rows = q.executeQuery()) {
                require(!rows.next(), "企业仍有员工账号，请保留该企业档案", 409);
            }
        }
    }

    Set<String> configuredPlatforms() throws SQLException {
        var result = new HashSet<String>();
        try (var stmt = db.createStatement(); var rows = stmt.executeQuery(
                "SELECT account FROM auth_accounts WHERE type='platform' AND password_hash IS NOT NULL")) {
            while (rows.next()) result.add(rows.getString("account"));
        }
        return Set.copyOf(result);
    }

    private LoginAccount account(ResultSet row) throws SQLException {
        var source = json.readValue(row.getString("body"), ROW);
        var login = LoginAccount.fromSource(row.getString("id"), row.getString("type"), row.getString("account"),
                row.getString("password_hash"), row.getLong("revision"), row.getBoolean("initial"),
                row.getString("employee_name"), row.getString("employee_phone"), row.getString("employee_role"),
                source);
        // Recheck the complete original position on login, session refresh and inside each write transaction.
        if (login == null || !demoReviewers.contains(source)) return login;
        var a = login.actor();
        if (!"platform".equals(a.type()) || !Set.of("审批员", "核查员", "复核员").contains(a.role()) || !a.id().equals(source.get("id"))) return login;
        return new LoginAccount(new Actor(a.id(), a.type(), a.account(), a.name(), a.phone(), a.role(),
                a.companyId(), a.company(), a.zone(), a.revision(), a.initial(), true), login.passwordHash());
    }

    private LoginAccount find(String condition, String value) throws SQLException {
        LoginAccount entry;
        try (var query = db.prepareStatement(SELECT + condition)) {
            query.setString(1, value);
            try (var row = query.executeQuery()) {
                entry = row.next() ? account(row) : null;
            }
        }
        if (entry == null || !"platform".equals(entry.actor().type())) return entry;
        var a=entry.actor();
        String type = companyType(a.role());
        if (type.isEmpty() || cityDispatch(a.role(),a.company())) return entry;
        try (var query = db.prepareStatement("""
                SELECT id, json_extract(body,'$.zone') FROM records
                WHERE kind='companies' AND json_extract(body,'$.status')='正常'
                    AND json_extract(body,'$.name')=? AND json_extract(body,'$.type')=?
                """)) {
            query.setString(1, a.company());
            query.setString(2, type);
            try (var row = query.executeQuery()) {
                if (!row.next()) return null;
                // Resolve legacy platform positions against the live company, not the old user row's default zone.
                var resolved=new Actor(a.id(),a.type(),a.account(),a.name(),a.phone(),a.role(),
                        row.getString(1),a.company(),row.getString(2),a.revision(),a.initial());
                return row.next() ? null : new LoginAccount(resolved,entry.passwordHash());
            }
        }
    }

    LoginAccount findLogin(String loginKey) throws SQLException {
        return find(" AND a.login_key=?", loginKey);
    }

    LoginAccount resolve(String id, long revision) throws SQLException {
        // A local-only limited desk, never a persistent user or a password-login alias.
        if (Actor.GRID_DEMO_ID.equals(id) && !demoReviewers.isEmpty())
            return checked(new LoginAccount(Actor.demoGrid(), null), revision);
        return checked(find(" AND a.id=?", id), revision);
    }

    LoginAccount verify(Actor expected) throws SQLException {
        require(expected != null, EXPIRED, 401);
        var login = resolve(expected.id(), expected.revision());
        require(login.actor().equals(expected), EXPIRED, 401);
        return login;
    }

    List<Actor> employees(Actor owner) throws SQLException {
        requireManager(verify(owner).actor());
        var result = new ArrayList<Actor>();
        try (var query = db.prepareStatement(SELECT + " AND a.type='employee' AND a.source_id=? ORDER BY a.rowid DESC")) {
            query.setString(1, owner.companyId());
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    var entry = account(rows);
                    if (entry != null) result.add(entry.actor());
                }
            }
        }
        return List.copyOf(result);
    }

    Actor change(Actor expected, Function<LoginAccount, LoginAccount> change) throws SQLException {
        var original = verify(expected);
        var updated = change.apply(original);
        Actor actor = updated.actor();
        boolean create = !expected.id().equals(actor.id());
        String loginKey = key(actor.account());
        try (var query = db.prepareStatement("SELECT 1 FROM auth_accounts WHERE login_key=? AND id<>?")) {
            query.setString(1, loginKey);
            query.setString(2, actor.id());
            try (var rows = query.executeQuery()) {
                require(!rows.next(), "登录账号已存在，请更换其他账号", 409);
            }
        }
        if (create) {
            requireManager(expected);
            require("employee".equals(actor.type()) && expected.companyId().equals(actor.companyId())
                    && roles(expected).contains(actor.role()), "不可为其他企业或岗位创建账号", 403);
            try (var insert = db.prepareStatement("""
                    INSERT INTO auth_accounts(id,source_id,type,account,login_key,employee_name,
                        employee_phone,employee_role,password_hash) VALUES(?,?,'employee',?,?,?,?,?,?)
                    """)) {
                insert.setString(1, actor.id());
                insert.setString(2, actor.companyId());
                insert.setString(3, actor.account());
                insert.setString(4, loginKey);
                insert.setString(5, actor.name());
                insert.setString(6, actor.phone());
                insert.setString(7, actor.role());
                insert.setString(8, updated.passwordHash());
                insert.executeUpdate();
            }
        } else {
            try (var update = db.prepareStatement("""
                    UPDATE auth_accounts SET custom_name=CASE WHEN account<>? THEN 1 ELSE custom_name END,
                        account=?,login_key=?,password_hash=?,initial=0,revision=revision+1
                    WHERE id=? AND revision=?
                    """)) {
                update.setString(1, actor.account());
                update.setString(2, actor.account());
                update.setString(3, loginKey);
                update.setString(4, updated.passwordHash());
                update.setString(5, actor.id());
                update.setLong(6, expected.revision());
                require(update.executeUpdate() == 1, EXPIRED, 401);
            }
        }
        boolean rename = !expected.account().equals(actor.account());
        boolean password = !Objects.equals(original.passwordHash(), updated.passwordHash());
        String action = create ? "新增员工" : !rename ? "修改密码" : password ? "修改账号及密码" : "修改账号";
        try (var audit = db.prepareStatement("""
                INSERT INTO auth_audit(operator_id,target_id,action,revision) VALUES(?,?,?,?)
                """)) {
            audit.setString(1, expected.id());
            audit.setString(2, actor.id());
            audit.setString(3, action);
            audit.setLong(4, actor.revision());
            audit.executeUpdate();
        }
        return actor;
    }
}
