package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.BatchIndex;
import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.RuleViolation;
import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.LoginAccount;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.repository.AccountRepository;
import cn.waste.regulation.domain.repository.RegistrationRepository;
import cn.waste.regulation.domain.repository.RegistryRepository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Keeps the existing SQLite contract. A writer obtains the lock before reading
 * the global version. Failures roll back history, sequence counters and files.
 */
public final class SqliteRegistry implements RegistryRepository, AccountRepository, RegistrationRepository {
    private static final TypeReference<LinkedHashMap<String,Object>> RECORD = new TypeReference<>() {};
    private static final TypeReference<Map<String,List<Map<String,Object>>>> SNAPSHOT = new TypeReference<>() {};
    private final ObjectMapper json;
    private final String url;

    public SqliteRegistry(Path file, ObjectMapper mapper) {
        this(file, mapper, false);
    }

    public SqliteRegistry(Path file, ObjectMapper mapper, boolean localDemo) {
        Path path = file.toAbsolutePath().normalize();
        this.url = "jdbc:sqlite:" + path;
        this.json = mapper;
        try {
            Files.createDirectories(path.getParent());
            try (var c = open(); var stmt = c.createStatement()) {
                stmt.execute("PRAGMA journal_mode=WAL");
            }
            transaction(true, c -> {
                initialize(c, localDemo);
                initializeBatchIndex(c);
                new SqliteAccounts(c, json).initialize();
                new SqliteRegistrations(c, json).initialize();
                return null;
            });
        } catch (IOException | SQLException e) {
            throw new IllegalStateException("无法初始化本机演示数据目录", e);
        }
    }

    private Connection open() throws SQLException {
        var connection = DriverManager.getConnection(url);
        try (var s = connection.createStatement()) {
            s.execute("PRAGMA busy_timeout=10000");
            s.execute("PRAGMA foreign_keys=ON");
            return connection;
        } catch (SQLException e) {
            connection.close();
            throw e;
        }
    }

    private interface Unit<T> { T run(Connection c) throws SQLException; }

    private <T> T transaction(boolean write, Unit<T> unit) {
        try (var c = open(); var s = c.createStatement()) {
            s.execute(write ? "BEGIN IMMEDIATE" : "BEGIN");
            try {
                var result = unit.run(c);
                s.execute("COMMIT");
                return result;
            } catch (RuntimeException | SQLException error) {
                try { s.execute("ROLLBACK"); }
                catch (SQLException rollback) { error.addSuppressed(rollback); }
                throw error;
            }
        } catch (SQLException error) {
            if (error.getErrorCode() == 19) throw new RuleViolation(409, "记录存在重复或仍有关联，请核对后再提交");
            throw new IllegalStateException("本机数据操作未完成", error);
        }
    }

    private void initialize(Connection c, boolean localDemo) throws SQLException {
        try (var s = c.createStatement()) {
            s.execute("CREATE TABLE IF NOT EXISTS meta (version INTEGER NOT NULL)");
            if (localDemo) s.execute("CREATE TABLE IF NOT EXISTS demo_fixture (name TEXT PRIMARY KEY)");
            s.execute("CREATE TABLE IF NOT EXISTS sequence (kind TEXT PRIMARY KEY, last_id INTEGER NOT NULL)");
            s.execute("CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT PRIMARY KEY, position INTEGER NOT NULL, body TEXT NOT NULL)");
            s.execute("CREATE TABLE IF NOT EXISTS revisions (version INTEGER, id TEXT, previous TEXT NOT NULL, PRIMARY KEY(version,id))");
            s.execute("""
                CREATE TABLE IF NOT EXISTS attachments (
                    id TEXT PRIMARY KEY, batch TEXT NOT NULL REFERENCES records(id), name TEXT NOT NULL,
                    mime TEXT NOT NULL, hash TEXT NOT NULL, content BLOB NOT NULL, UNIQUE(batch,hash))
                """);
            try (var rs = s.executeQuery("SELECT version FROM meta")) {
                if (rs.next()) return;
            }
            s.execute("INSERT INTO meta VALUES (1)");
            if (localDemo) s.execute("INSERT INTO demo_fixture VALUES ('dongguan-east-v1')");
        }
        try (var insert = c.prepareStatement("INSERT INTO records(kind,id,position,body) VALUES(?,?,?,?)");
             var count = c.prepareStatement("INSERT INTO sequence(kind,last_id) VALUES(?,?)")) {
            var sample = demo(localDemo);
            for (var table : sample.entrySet()) {
                int position = 0, max = 0;
                for (var row : table.getValue()) {
                    String id = row.get("id").toString();
                    max = Math.max(max, Integer.parseInt(id.substring(id.lastIndexOf('-')+1)));
                    insert.setString(1, table.getKey());
                    insert.setString(2, id);
                    insert.setInt(3, position--);
                    insert.setString(4, json.writeValueAsString(row));
                    insert.addBatch();
                }
                count.setString(1, table.getKey());
                count.setInt(2, max);
                count.addBatch();
            }
            insert.executeBatch();
            count.executeBatch();
        }
    }

    /** Original accounts for validating local demo aliases at startup. */
    public List<Map<String,Object>> demoUsers() {
        // Match the original seed even after restarting or changing business records.
        boolean east = transaction(false, c -> {
            try (var s = c.createStatement(); var rs = s.executeQuery(
                    "SELECT 1 FROM demo_fixture WHERE name='dongguan-east-v1'")) {
                return rs.next();
            }
        });
        return demo(east).get("users");
    }

    private void initializeBatchIndex(Connection c) throws SQLException {
        try (var update = c.prepareStatement("UPDATE records SET body=? WHERE id=?")) {
            for (var row : BatchIndex.backfill(read(c))) {
                update.setString(1, json.writeValueAsString(row));
                update.setString(2, (String) row.get("id"));
                update.addBatch();
            }
            update.executeBatch();
        }
        try (var s = c.createStatement()) {
            s.execute("CREATE UNIQUE INDEX IF NOT EXISTS batch_no ON records(json_extract(body,'$.batchNo'))"
                    + " WHERE kind IN ('batches','dossiers')");
        }
    }

    private Map<String,List<Map<String,Object>>> demo(boolean east) {
        // Direct JAR restarts must use the same sample as the Dongguan preview launchers.
        String sample = "park".equals(System.getenv("WASTE_SCENARIO")) ? "/demo/state.json" : "/demo/dongguan.json";
        try (var in = Objects.requireNonNull(getClass().getResourceAsStream(sample))) {
            var data = json.readValue(in, SNAPSHOT);
            if (east) {
                var pickup = data.get("dossiers").stream().filter(r -> "YW-2612-007".equals(r.get("id")))
                        .findFirst().orElseThrow();
                for (var user : data.get("users")) {
                    if ("demo01".equals(user.get("account"))) user.put("company", pickup.get("company"));
                    if ("demo05".equals(user.get("account"))) user.put("company", pickup.get("destination"));
                }
            }
            return data;
        } catch (IOException e) {
            throw new IllegalStateException("无法读取演示样本", e);
        }
    }

    @Override
    public Registry read() {
        return transaction(false, c -> DemoPlateAliases.snapshot(read(c)));
    }

    @Override
    public Registry readForState(Actor actor) {
        return transaction(false, c -> snapshot(c, actor));
    }

    // Enrich only the outgoing snapshot. Neither the mutable registry nor its revisions store this projection.
    private Registry snapshot(Connection c, Actor actor) throws SQLException {
        Registry state = read(c);
        if (AccessPolicy.isBranch(actor))
            new SqliteRegistrations(c, json).attachApprovals(actor, state.data().get("companies"));
        return DemoPlateAliases.snapshot(state);
    }

    private Registry read(Connection c) throws SQLException {
        long version;
        var data = new LinkedHashMap<String,List<Map<String,Object>>>();
        for (String k : Values.PREFIX.keySet()) data.put(k, new ArrayList<>());
        try (var s = c.createStatement(); var rs = s.executeQuery("SELECT version FROM meta")) {
            if (!rs.next()) throw new SQLException("Missing registry version");
            version = rs.getLong(1);
        }
        try (var s = c.createStatement(); var rs = s.executeQuery("SELECT kind,body FROM records ORDER BY position DESC,rowid DESC")) {
            while (rs.next()) {
                String kind = rs.getString("kind");
                if (!data.containsKey(kind)) continue;
                var row = json.readValue(rs.getString("body"), RECORD);
                if (kind.equals("sites")) row.putIfAbsent("samples", new ArrayList<>());
                data.get(kind).add(row);
            }
        }
        data.get("rules").sort(Comparator.comparing(r -> !Values.LEVEL_RULE.equals(r.get("id"))));
        return new Registry(version, data);
    }

    @Override
    public Registry update(Actor actor, BiFunction<Registry, Map<String,Integer>, Change> action) {
        return transaction(true, c -> {
            new SqliteAccounts(c, json).verify(actor);
            Registry state = read(c);
            var plates = new DemoPlateAliases(state);
            plates.exposeKeys(state);
            var sequence = new LinkedHashMap<String,Integer>();
            try (var s = c.createStatement(); var rs = s.executeQuery("SELECT kind,last_id FROM sequence")) {
                while (rs.next()) sequence.put(rs.getString("kind"), rs.getInt("last_id"));
            }
            Change change = action.apply(state, sequence);
            plates.restoreKeys(change);
            save(c, change, state.version()+1);
            try (var next = c.prepareStatement("INSERT INTO sequence(last_id,kind) VALUES(?,?) ON CONFLICT(kind) DO UPDATE SET last_id=excluded.last_id")) {
                for (var entry : sequence.entrySet()) {
                    next.setInt(1, entry.getValue());
                    next.setString(2, entry.getKey());
                    next.addBatch();
                }
                next.executeBatch();
            }
            try (var s = c.createStatement()) {
                s.executeUpdate("UPDATE meta SET version=version+1");
            }
            return snapshot(c, actor);
        });
    }

    private void save(Connection c, Change change, long version) throws SQLException {
        try (var rev = c.prepareStatement("INSERT INTO revisions(version,id,previous) SELECT ?,id,body FROM records WHERE id=?");
             var remove = c.prepareStatement("DELETE FROM records WHERE id=?");
             var write = c.prepareStatement("""
                     INSERT INTO records(kind,id,position,body) VALUES(?,?,?,?)
                     ON CONFLICT(id) DO UPDATE SET body=excluded.body
                     """)) {
            var accounts = new SqliteAccounts(c, json);
            for (Change.Mutation edit : change.mutations()) {
                rev.setLong(1, version);
                rev.setString(2, edit.id());
                boolean existed = rev.executeUpdate() != 0;
                if (existed && edit.kind().equals("companies")) accounts.invalidatePositions(edit.id());
                if (edit.row() == null) {
                    if (edit.kind().equals("companies")) accounts.checkDeletion(edit.id());
                    remove.setString(1, edit.id());
                    remove.executeUpdate();
                } else {
                    write.setString(1, edit.kind());
                    write.setString(2, edit.id());
                    write.setLong(3, version);
                    write.setString(4, json.writeValueAsString(edit.row()));
                    write.executeUpdate();
                    if (edit.kind().equals("companies") || edit.kind().equals("users")) {
                        accounts.synchronize(edit.kind(), edit.row(), existed);
                    }
                }
            }
        }
        var file = change.evidence();
        if (file != null) {
            try (var write = c.prepareStatement("INSERT INTO attachments(id,batch,name,mime,hash,content) VALUES(?,?,?,?,?,?)")) {
                write.setString(1, file.id());
                write.setString(2, file.batch());
                write.setString(3, file.name());
                write.setString(4, file.mime());
                write.setString(5, file.hash());
                write.setBytes(6, file.content());
                write.executeUpdate();
            }
        }
    }

    @Override
    public LoginAccount findLogin(String normalizedAccount) {
        return transaction(false, c -> new SqliteAccounts(c, json).findLogin(normalizedAccount));
    }

    @Override
    public LoginAccount resolveLogin(String id, long revision) {
        return transaction(false, c -> new SqliteAccounts(c, json).resolve(id, revision));
    }

    @Override
    public Set<String> configuredPlatforms() {
        return transaction(false, c -> new SqliteAccounts(c, json).configuredPlatforms());
    }

    @Override
    public List<Actor> employees(Actor actor) {
        return transaction(false, c -> new SqliteAccounts(c, json).employees(actor));
    }

    @Override
    public Actor changeAccount(Actor actor, Function<LoginAccount, LoginAccount> change) {
        return transaction(true, c -> new SqliteAccounts(c, json).change(actor, change));
    }

    @Override public List<String> registrationZones() {
        return transaction(false, c -> new SqliteRegistrations(c, json).zones());
    }

    @Override public Map<String,Object> applyRegistration(Map<String,Object> form, String hash, boolean recovery) {
        return transaction(true, c -> new SqliteRegistrations(c, json).apply(form, hash, recovery));
    }

    @Override public Map<String,Object> registrationProgress(String id, Predicate<String> check, Map<String,Object> changes) {
        return transaction(!changes.isEmpty(), c -> new SqliteRegistrations(c, json).progress(id, check, changes));
    }

    @Override public List<Map<String,Object>> pendingRegistrations(Actor actor) {
        return transaction(false, c -> new SqliteRegistrations(c, json).pending(actor));
    }

    @Override public Map<String,Object> reviewRegistration(Actor actor, String id, int revision, String decision, String note) {
        return transaction(true, c -> new SqliteRegistrations(c, json).review(actor, id, revision, decision, note));
    }

    @Override
    public Evidence file(String id) {
        return transaction(false, c -> {
            try (var query = c.prepareStatement("SELECT batch,name,mime,hash,content FROM attachments WHERE id=?")) {
                query.setString(1, id);
                try (var rs = query.executeQuery()) {
                    if (!rs.next()) throw new RuleViolation(404, "找不到该凭证");
                    return new Evidence(id, rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getBytes(5));
                }
            }
        });
    }
}
