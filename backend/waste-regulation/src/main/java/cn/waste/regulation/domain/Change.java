package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Operation;
import cn.waste.regulation.domain.model.Registry;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** One transaction-scoped change set. Persists the primary record and every side effect together. */
public final class Change {
    public record Mutation(String kind, String id, Map<String,Object> row) {}
    final String key, id, action, role, account, note, now;
    final Map<String,Object> fields;
    private final Registry registry;
    private final Map<String,Integer> counters;
    private final Map<String,Mutation> changes = new LinkedHashMap<>();
    private Evidence evidence;

    public Change(Registry registry, Map<String,Integer> counters, Operation request) {
        require(request.version() == registry.version(), "记录已更新，请刷新后重新核对再提交", 409);
        this.registry = registry;
        this.counters = counters;
        key = mandatory(request.key(), "业务类型");
        id = text(request.id());
        action = mandatory(request.action(), "操作类型");
        role = mandatory(request.role(), "演示岗位");
        fields = request.fields() == null ? Map.of() : request.fields();
        require(ROLES.contains(role), "请选择有效演示岗位", 403);
        var enabled = rows("users").stream().filter(u -> role.equals(u.get("role")) && "启用".equals(u.get("status")))
                .map(u -> text(u.get("account"))).toList();
        require(!enabled.isEmpty(), "该岗位暂无启用账号，请切换演示岗位", 403);
        account = request.account() == null ? enabled.getFirst() : request.account();
        require(enabled.contains(account), "请重新选择该岗位下的启用账号", 403);
        require(PREFIX.containsKey(key) && !key.equals("logs"), "不支持修改此类记录");
        note = text(fields.get("note"));
        now = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    public Change apply() {
        Map<String,Object> row = id.isEmpty() ? null : get(key, id);
        if (row != null) touch(key, row);
        switch (key) {
            case "batches" -> BatchWorkflow.apply(this, row);
            case "alerts" -> AlertWorkflow.apply(this, row);
            default -> Archives.apply(this, row);
        }
        return this;
    }

    public Collection<Mutation> mutations() { return changes.values(); }
    public Evidence evidence() { return evidence; }

    void allow(String... roles) {
        require(role.equals(ADMIN) || Arrays.asList(roles).contains(role), "当前岗位无权执行此操作", 403);
    }

    List<Map<String,Object>> rows(String kind) {
        return registry.data().get(kind);
    }

    Map<String,Object> get(String kind, String id) {
        return get(kind, id, "id");
    }

    Map<String,Object> get(String kind, String value, String field) {
        return rows(kind).stream().filter(r -> Objects.equals(r.get(field), value)).findFirst()
                .orElseThrow(() -> new RuleViolation(404, "找不到对应记录：" + value));
    }

    void unique(String field, String value) {
        if (!value.isEmpty()) {
            require(rows(key).stream().noneMatch(r -> !id.equals(r.get("id")) && value.equals(r.get(field))),
                    "记录已存在：" + value, 409);
        }
    }

    Map<String,Object> add(String kind, Map<String,Object> values) {
        int n = counters.merge(kind, 1, Integer::sum);
        String identifier = String.format(Locale.ROOT, "%s-2612-%03d", PREFIX.get(kind), n);
        var row = map("id", identifier, "date", TODAY, "zone", "东部园区", "status", "正常");
        row.putAll(values);
        rows(kind).addFirst(row);
        touch(kind, row);
        return row;
    }

    void touch(String kind, Map<String,Object> row) {
        String identifier = (String) row.get("id");
        changes.put(identifier, new Mutation(kind, identifier, row));
    }

    void delete() {
        changes.put(id, new Mutation(key, id, null));
    }

    void event(Map<String,Object> row, String action, String note) {
        event(row, action, note, role);
    }

    void event(Map<String,Object> row, String action, String note, String actor) {
        var item = map("action", action, "time", now, "note", note, "role", actor,
                "account", actor.equals("系统") ? "system" : account);
        if (row.containsKey("events")) history(row, "events").add(item);
        var log = map("name", action, "zone", row.get("zone"), "target", row.get("id"), "status", "成功");
        log.putAll(item);
        add("logs", log);
    }

    String upload(Map<String,Object> batch) {
        evidence = Evidence.from(id, fields);
        var files = history(batch, "files");
        require(files.stream().noneMatch(f -> evidence.hash().equals(f.get("sha256"))), "本批次已上传同一文件", 409);
        files.add(map("id", evidence.id(), "name", evidence.name(), "size", evidence.content().length,
                "sha256", evidence.hash(), "note", note, "time", now, "role", role, "account", account,
                "receipt", batch.get("receipt"), "received", batch.get("received")));
        return evidence.name();
    }
}
