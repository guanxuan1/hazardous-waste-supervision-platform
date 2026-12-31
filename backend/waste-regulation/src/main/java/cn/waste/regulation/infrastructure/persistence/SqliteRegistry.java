package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.BatchIndex;
import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.DriverSample;
import cn.waste.regulation.domain.DriverQualifications;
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
    private final String sample;
    private final List<Map<String,Object>> demoReviewers;

    public SqliteRegistry(Path file, ObjectMapper mapper) {
        this(file, mapper, false);
    }

    public SqliteRegistry(Path file, ObjectMapper mapper, boolean localDemo) {
        this(file, mapper, localDemo, System.getenv("WASTE_SCENARIO"));
    }

    /** The scenario selects the initial sample only. Reopening an existing file never reseeds it. */
    public SqliteRegistry(Path file, ObjectMapper mapper, boolean localDemo, String scenario) {
        Path path = file.toAbsolutePath().normalize();
        this.url = "jdbc:sqlite:" + path;
        this.json = mapper;
        this.sample = "park".equals(scenario) ? "/demo/state.json" : "/demo/dongguan.json";
        this.demoReviewers = localDemo && "/demo/dongguan.json".equals(sample)
                ? demo(false).get("users").stream()
                    .filter(u -> Set.of("demo02", "demo06", "demo07").contains(u.get("account"))).toList()
                : List.of();
        try {
            Files.createDirectories(path.getParent());
            try (var c = open(); var stmt = c.createStatement()) {
                stmt.execute("PRAGMA journal_mode=WAL");
            }
            transaction(true, c -> {
                initialize(c, localDemo);
                initializeBatchIndex(c);
                accounts(c).initialize();
                registrations(c).initialize();
                return null;
            });
        } catch (IOException | SQLException e) {
            throw new IllegalStateException("无法初始化本机演示数据目录", e);
        }
    }

    private SqliteAccounts accounts(Connection c) {
        return new SqliteAccounts(c, json, demoReviewers);
    }

    private SqliteRegistrations registrations(Connection c) {
        return new SqliteRegistrations(c, json, demoReviewers);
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
            // Keep the original images and ID numbers out of normal registry loads and revisions.
            s.execute("""
                CREATE TABLE IF NOT EXISTS driver_applications (
                    id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES records(id), body TEXT NOT NULL)
                """);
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
            registrations(c).attachApprovals(actor, state.data().get("companies"));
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
    public Registry update(Actor actor, Actor dispatch, BiFunction<Registry, Map<String,Integer>, Change> action) {
        return transaction(true, c -> update(c,actor,dispatch,action));
    }

    public void installDriverSample(Actor dispatcher, Actor driver) {
        if (dispatcher == null || driver == null || demoReviewers.isEmpty()) return;
        try {
            transaction(true, c -> {
                try (var s = c.createStatement()) {
                    if (s.executeUpdate("""
                            INSERT OR IGNORE INTO demo_fixture(name)
                            SELECT 'driver-pickup-v1' WHERE EXISTS
                            (SELECT 1 FROM demo_fixture WHERE name='dongguan-east-v1')
                            """) == 0) return null;
                }
                accounts(c).verify(driver);
                return update(c,dispatcher,null,(state,counters) ->
                        DriverSample.assign(state,counters,dispatcher,driver));
            });
        } catch (RuleViolation conflict) {
            // A changed plan, occupied slot or expired qualification must never block startup.
            System.getLogger(getClass().getName()).log(System.Logger.Level.WARNING,
                    "未添加默认司机任务，原有业务不变：" + conflict.getMessage());
        }
    }

    private Registry update(Connection c,Actor actor, Actor dispatch,
                            BiFunction<Registry, Map<String,Integer>, Change> action) throws SQLException {
        var accounts = accounts(c);
        accounts.verify(actor);
        if (dispatch != null) accounts.verify(dispatch);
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
    }

    @Override
    public Map<String,Object> qualification(Actor actor, String personId, String applicationId) {
        return transaction(false, c -> {
            accounts(c).verify(actor);
            var person = read(c).data().get("people").stream().filter(p -> personId.equals(p.get("id")))
                    .findFirst().orElseThrow(() -> new RuleViolation(404,"未找到驾驶员档案"));
            DriverQualifications.pending(actor,person,applicationId);
            try (var s=c.prepareStatement("SELECT body FROM driver_applications WHERE id=? AND person=?")) {
                s.setString(1,applicationId);
                s.setString(2,personId);
                try (var rs=s.executeQuery()) {
                    if (!rs.next()) throw new RuleViolation(404,"未找到本次证件材料");
                    return json.readValue(rs.getString(1), RECORD);
                }
            }
        });
    }

    private void save(Connection c, Change change, long version) throws SQLException {
        var application=change.qualification();
        if (application!=null) {
            try (var insert=c.prepareStatement("INSERT INTO driver_applications(id,person,body) VALUES(?,?,?)")) {
                insert.setString(1,Values.text(application.get("id")));
                insert.setString(2,Values.text(application.get("personId")));
                insert.setString(3,json.writeValueAsString(application));
                insert.executeUpdate();
            }
        }
        var attached=change.evidence();
        if (attached!=null && attached.mime().startsWith("image/")) {
            for (var edit:change.mutations()) {
                if (!attached.batch().equals(edit.id()) || edit.row()==null || !(edit.row().get("files") instanceof List<?> files)) continue;
                for(Object item:files) if (item instanceof Map<?,?> f && attached.id().equals(f.get("id")) && f.get("replaces") instanceof String old) {
                    try (var q=c.prepareStatement("SELECT content FROM attachments WHERE id=? AND batch=? AND mime LIKE 'image/%'")) {
                        q.setString(1,old); q.setString(2,attached.batch());
                        try (var previous=q.executeQuery()) {
                            if(previous.next()) cn.waste.regulation.domain.WaterMaterials.compareReplacement(edit.row(),attached,previous.getBytes(1));
                        }
                    }
                }
            }
        }
        try (var rev = c.prepareStatement("INSERT INTO revisions(version,id,previous) SELECT ?,id,body FROM records WHERE id=?");
             var remove = c.prepareStatement("DELETE FROM records WHERE id=?");
             var write = c.prepareStatement("""
                     INSERT INTO records(kind,id,position,body) VALUES(?,?,?,?)
                     ON CONFLICT(id) DO UPDATE SET body=excluded.body
                     """)) {
            var accounts = accounts(c);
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
        return transaction(false, c -> accounts(c).findLogin(normalizedAccount));
    }

    @Override
    public LoginAccount resolveLogin(String id, long revision) {
        return transaction(false, c -> accounts(c).resolve(id, revision));
    }

    @Override
    public Set<String> configuredPlatforms() {
        return transaction(false, c -> accounts(c).configuredPlatforms());
    }

    @Override
    public List<Actor> employees(Actor actor) {
        return transaction(false, c -> accounts(c).employees(actor));
    }

    @Override
    public Actor changeAccount(Actor actor, Function<LoginAccount, LoginAccount> change) {
        return transaction(true, c -> accounts(c).change(actor, change));
    }

    @Override public List<String> registrationZones() {
        return transaction(false, c -> registrations(c).zones());
    }

    @Override public Map<String,Object> applyRegistration(Map<String,Object> form, String hash, boolean recovery) {
        return transaction(true, c -> registrations(c).apply(form, hash, recovery));
    }

    @Override public Map<String,Object> registrationProgress(String id, Predicate<String> check, Map<String,Object> changes) {
        return transaction(!changes.isEmpty(), c -> registrations(c).progress(id, check, changes));
    }

    @Override public List<Map<String,Object>> pendingRegistrations(Actor actor) {
        return transaction(false, c -> registrations(c).pending(actor));
    }

    @Override public Map<String,Object> reviewRegistration(Actor actor, String id, int revision, String decision, String note) {
        return transaction(true, c -> registrations(c).review(actor, id, revision, decision, note));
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
