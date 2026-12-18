package cn.waste.regulation.infrastructure.persistence;

import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.RuleViolation;
import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.repository.RegistryRepository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import java.util.function.BiFunction;

/**
 * Keeps the existing SQLite contract. A writer obtains the lock before reading
 * the global version. Failures roll back history, sequence counters and files.
 */
public final class SqliteRegistry implements RegistryRepository {
    private static final TypeReference<LinkedHashMap<String,Object>> RECORD = new TypeReference<>() {};
    private static final TypeReference<Map<String,List<Map<String,Object>>>> SNAPSHOT = new TypeReference<>() {};
    private final ObjectMapper json;
    private final String url;

    public SqliteRegistry(Path file, ObjectMapper mapper) {
        Path path = file.toAbsolutePath().normalize();
        this.url = "jdbc:sqlite:" + path;
        this.json = mapper;
        try {
            Files.createDirectories(path.getParent());
            try (var c = open(); var stmt = c.createStatement()) {
                stmt.execute("PRAGMA journal_mode=WAL");
            }
            transaction(true, c -> {
                initialize(c);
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

    private void initialize(Connection c) throws SQLException {
        try (var s = c.createStatement()) {
            s.execute("CREATE TABLE IF NOT EXISTS meta (version INTEGER NOT NULL)");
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
        }
        try (var in = Objects.requireNonNull(getClass().getResourceAsStream("/demo/state.json"));
             var insert = c.prepareStatement("INSERT INTO records(kind,id,position,body) VALUES(?,?,?,?)");
             var count = c.prepareStatement("INSERT INTO sequence(kind,last_id) VALUES(?,?)")) {
            var sample = json.readValue(in, SNAPSHOT);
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
        } catch (IOException e) {
            throw new IllegalStateException("无法读取演示样本", e);
        }
    }

    @Override
    public Registry read() {
        return transaction(false, c -> DemoPlateAliases.snapshot(read(c)));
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
    public Registry update(BiFunction<Registry, Map<String,Integer>, Change> action) {
        return transaction(true, c -> {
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
            try (var next = c.prepareStatement("UPDATE sequence SET last_id=? WHERE kind=?")) {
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
            return DemoPlateAliases.snapshot(read(c));
        });
    }

    private void save(Connection c, Change change, long version) throws SQLException {
        try (var rev = c.prepareStatement("INSERT INTO revisions(version,id,previous) SELECT ?,id,body FROM records WHERE id=?");
             var remove = c.prepareStatement("DELETE FROM records WHERE id=?");
             var write = c.prepareStatement("""
                     INSERT INTO records(kind,id,position,body) VALUES(?,?,?,?)
                     ON CONFLICT(id) DO UPDATE SET body=excluded.body
                     """)) {
            for (Change.Mutation edit : change.mutations()) {
                rev.setLong(1, version);
                rev.setString(2, edit.id());
                rev.executeUpdate();
                if (edit.row() == null) {
                    remove.setString(1, edit.id());
                    remove.executeUpdate();
                } else {
                    write.setString(1, edit.kind());
                    write.setString(2, edit.id());
                    write.setLong(3, version);
                    write.setString(4, json.writeValueAsString(edit.row()));
                    write.executeUpdate();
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
