package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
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
    final Actor actor;
    final Map<String,Object> fields;
    private final Registry registry;
    private final AccessPolicy access;
    private final Map<String,Integer> counters;
    private final Map<String,Mutation> changes = new LinkedHashMap<>();
    private final Map<String,String> batchStates = new HashMap<>();
    private Evidence evidence;

    public Change(Registry registry, Map<String,Integer> counters, Operation request, Actor actor) {
        request.verifyActor(actor);
        this.actor = actor;
        access = new AccessPolicy(registry, actor);
        require(request.version() == registry.version(), "记录已更新，请刷新后重新核对再提交", 409);
        this.registry = registry;
        this.counters = counters;
        key = mandatory(request.key(), "业务类型");
        id = text(request.id());
        action = mandatory(request.action(), "操作类型");
        role = actor.role();
        account = actor.account();
        fields = request.fields() == null ? new LinkedHashMap<>() : new LinkedHashMap<>(request.fields());
        require(PREFIX.containsKey(key) && !key.equals("logs"), "不支持修改此类记录");
        if (key.equals("batches")) {
            for (var batch : rows(key)) batchStates.put(text(batch.get("id")), text(batch.get("status")));
        }
        note = text(fields.get("note"));
        now = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    public Change apply() {
        Map<String,Object> row = id.isEmpty() ? null : get(key, id);
        access.requireChange(this, row);
        if (row != null) touch(key, row);
        if ("linkRecords".equals(action)) {
            BatchIndex.link(this, row);
        } else if (!Clearance.command(this,row)) switch (key) {
            case "batches" -> BatchWorkflow.apply(this, row);
            case "alerts" -> AlertWorkflow.apply(this, row);
            case "rules" -> RuleGovernance.apply(this, row);
            case "models" -> ModelRegistry.apply(this, row);
            case "dossiers" -> Dossiers.apply(this, row);
            default -> Archives.apply(this, row);
        }
        Clearance.refresh(this);
        return this;
    }

    public Collection<Mutation> mutations() { return changes.values(); }
    Registry snapshot() { return registry; }
    Registry planning() { return access.planning(); }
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
        if (WaterRecords.isWater(row)) {
            item.put("organization", "系统".equals(actor) ? "平台" : this.actor.company());
            item.put("businessDay", TODAY);
            item.put("status", row.get("status"));
            item.put("submission", row.getOrDefault("submission", 0));
            WaterInbox.timing(row,item,this.action);
            if ("reject".equals(this.action)) item.put("returnItems",text(fields.get("returnItems")));
        }
        if ("batches".equals(key) && row.get("id") instanceof String batchId && batchId.startsWith("PC-")) {
            String after = text(row.get("status"));
            boolean abnormal = rows("alerts").stream().anyMatch(a ->
                    batchId.equals(a.get("batch")) && !"已办结".equals(a.get("status")));
            item.putAll(map("beforeStatus", batchStates.getOrDefault(batchId, ""), "afterStatus", after,
                    "abnormal", abnormal, "businessDay", TODAY));
            batchStates.put(batchId, after);
        }
        if (row.containsKey("events")) history(row, "events").add(item);
        var log = map("name", action, "zone", row.get("zone"), "target", row.get("id"), "status", "成功");
        log.putAll(item);
        log.put("status","成功");
        add("logs", log);
    }

    String upload(Map<String,Object> batch) {
        evidence = Evidence.from(id, fields);
        var files = history(batch, "files");
        require(files.stream().noneMatch(f -> evidence.hash().equals(f.get("sha256"))), "本批次已上传同一文件", 409);
        var info=map("id", evidence.id(), "name", evidence.name(), "size", evidence.content().length,
                "sha256", evidence.hash(), "note", note, "time", now, "role", role, "account", account,
                "purpose", WaterRecords.isWater(batch) ? WaterForms.purpose(this,batch) : Clearance.purpose(this,batch),
                "task", "batches".equals(key) ? TraceInput.task(batch) : batch.get("id"),
                "receipt", batch.get("receipt"), "received", batch.get("received"));
        // The blob store is unique by dossier and digest. Restore a detached file without rewriting past submissions.
        if (batch.containsKey("detached")) {
            var detached=history(batch,"detached");
            var found=detached.stream().filter(f -> evidence.hash().equals(f.get("sha256"))).findFirst();
            if (found.isPresent()) {
                info.putAll(found.get());
                detached.remove(found.get());
                evidence=null;
            }
        }
        files.add(info);
        return text(info.get("name"));
    }
}
