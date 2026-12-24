package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Per-snapshot scope. The workflow still checks the specific action, role and business status. */
public final class AccessPolicy {
    static final String MASK = "***********";
    private static final String ENTERPRISE = "企业经办人", CENTER = "处置员", DRIVER = "驾驶员";
    private static final Set<String> TENANT_ROLES = Set.of(ENTERPRISE, CENTER, DRIVER);
    private static final String DENIED = "当前账号无权办理其他企业或人员的业务";
    private final Registry registry;
    private final Actor actor;
    private final boolean scoped;
    private final Set<String> drivers = new HashSet<>();
    private final Set<String> tasks = new HashSet<>();
    private final Set<String> plates = new HashSet<>();

    AccessPolicy(Registry registry, Actor actor) {
        this.registry = registry;
        this.actor = actor;
        scoped = actor != null && actor.role() != null && TENANT_ROLES.contains(actor.role());
        if (actor == null) return;
        require(ROLES.contains(text(actor.role())) && !text(actor.account()).isEmpty()
                && !text(actor.id()).isEmpty() && !text(actor.name()).isEmpty(), "请重新登录", 403);
        boolean platform = "platform".equals(actor.type());
        if (platform) {
            require(rows("users").stream().anyMatch(u -> actor.id().equals(u.get("id"))
                    && actor.account().equals(u.get("account")) && actor.role().equals(u.get("role"))
                    && (!scoped || (actor.name().equals(u.get("name")) && Objects.equals(actor.company(), u.get("company"))))
                    && "启用".equals(u.get("status"))), "账号或岗位已变更，请重新登录", 403);
            if (!scoped) return;
        } else {
            require(scoped && ("employee".equals(actor.type()) || ("company".equals(actor.type())
                    && actor.id().equals(actor.companyId()) && !DRIVER.equals(actor.role()))), "账号类型与岗位不符", 403);
        }
        String type = ENTERPRISE.equals(actor.role()) ? "产废企业" : "处置单位";
        require(!text(actor.company()).isEmpty() && rows("companies").stream().anyMatch(org ->
                (platform || Objects.equals(actor.companyId(), org.get("id"))) && actor.company().equals(org.get("name"))
                && type.equals(org.get("type")) && "正常".equals(org.get("status"))), "所属企业或岗位已变更，请重新登录", 403);

        // Vehicles are assigned through a named driver. A name shared by companies is ambiguous.
        var otherDrivers = new HashSet<String>();
        for (var person : rows("people")) {
            if (!DRIVER.equals(person.get("role"))) continue;
            var names = owns(person) ? drivers : otherDrivers;
            names.add(text(person.get("name")));
        }
        drivers.removeAll(otherDrivers);
        drivers.remove("");
        if (DRIVER.equals(actor.role())) drivers.retainAll(Set.of(actor.name()));
        for (String kind : List.of("batches", "dossiers")) {
            for (var row : rows(kind)) {
                if (!related(kind, row)) continue;
                tasks.add(text(row.get("id")));
                String plate = text(row.get("plate"));
                // Only the dispatch workflow assigns a verified vehicle. Water forms accept manual plates.
                if ("batches".equals(kind) && !plate.isEmpty()) plates.add(plate);
            }
        }
    }

    private List<Map<String,Object>> rows(String key) {
        return registry.data().getOrDefault(key, List.of());
    }

    private boolean owns(Map<String,Object> row) {
        return actor.company().equals(row.get("company"));
    }

    private boolean related(String kind, Map<String,Object> row) {
        return switch (actor.role()) {
            case ENTERPRISE -> owns(row);
            case CENTER -> owns(row) || (actor.company().equals(row.get("destination"))
                    && !"草稿".equals(row.get("status")));
            case DRIVER -> actor.name().equals(row.get("driver")) && drivers.contains(actor.name())
                    && ("batches".equals(kind) || "pickup".equals(row.get("kind")));
            default -> false;
        };
    }

    private boolean visible(String kind, Map<String,Object> row) {
        if (actor == null) return !Set.of("users", "logs", "messages", "reports").contains(kind);
        if (!scoped) return true;
        boolean driver = DRIVER.equals(actor.role());
        return switch (kind) {
            case "wastes", "rules" -> true;
            case "companies" -> actor.company().equals(row.get("name"))
                    || (ENTERPRISE.equals(actor.role()) && "处置单位".equals(row.get("type"))
                    && "正常".equals(row.get("status")));
            case "batches", "dossiers" -> tasks.contains(row.get("id"));
            case "contracts" -> !driver && related(kind, row);
            case "vehicles" -> plates.contains(row.get("plate")) || drivers.contains(row.get("driver"));
            case "people" -> owns(row) && (!driver || (DRIVER.equals(row.get("role"))
                    && actor.name().equals(row.get("name"))));
            case "alerts" -> (!driver && owns(row)) || tasks.contains(row.get("batch")) || tasks.contains(row.get("source"));
            case "sites", "devices", "reagents", "checks", "messages", "reports" -> !driver && owns(row);
            default -> false;
        };
    }

    void requireChange(Change change, Map<String,Object> row) {
        if (!scoped) return;
        require(Set.of("sites", "reagents", "messages", "reports", "batches", "dossiers").contains(change.key), DENIED, 403);
        if (row != null) require(visible(change.key, row), DENIED, 403);
        var fields = change.fields;
        // Check both sides of an edit so a client cannot move an existing record between companies.
        if (fields.containsKey("company")) require(actor.company().equals(text(fields.get("company"))), DENIED, 403);
        if (!"save".equals(change.action)) return;
        if ("dossiers".equals(change.key)) {
            if ("project".equals(text(fields.get("kind")))) {
                require(owns(change.get("sites", mandatory(fields.get("source"), "产废点"))), DENIED, 403);
                return;
            }
            if (!text(fields.get("parent")).isEmpty()) {
                require(owns(change.get("dossiers", text(fields.get("parent")))), DENIED, 403);
            }
        }
        if (row == null) require(fields.containsKey("company"), "请选择所属企业");
    }

    public static Registry view(Registry registry, Actor actor) {
        var access = new AccessPolicy(registry, actor);
        var data = new LinkedHashMap<String,List<Map<String,Object>>>();
        registry.data().forEach((kind, rows) -> data.put(kind, rows.stream()
                .filter(row -> access.visible(kind, row))
                .map(row -> access.project(kind, row)).toList()));
        return new Registry(registry.version(), data);
    }

    private Map<String,Object> project(String kind, Map<String,Object> original) {
        var row = new LinkedHashMap<>(original);
        if ("batches".equals(kind) && actor != null && !ENTERPRISE.equals(actor.role())) {
            DispatchTrip.describe(row, rows("batches"));
        }
        // Demo contacts appear in both the company and personnel archives, sometimes with the same number.
        if (!text(row.get("phone")).isEmpty()) row.put("phone", MASK);
        if (scoped && "companies".equals(kind) && !actor.company().equals(row.get("name"))) {
            row.keySet().retainAll(Set.of("id", "name", "type", "zone", "date", "status"));
        }
        if (scoped && "vehicles".equals(kind) && !drivers.contains(row.get("driver"))) {
            row.keySet().removeAll(Set.of("licence", "tracker", "team"));
        }
        if (actor == null) {
            row.keySet().removeAll(Set.of("contact", "address", "licence", "tracker", "endpoint", "permit",
                    "note", "manager", "collectSource", "receiveSource"));
            if (row.containsKey("files")) row.put("files", List.of());
        }
        if (scoped || actor == null) {
            // Proposals can include tasks and samples from other companies.
            row.keySet().removeAll(Set.of("dispatchDecision", "plannedRoute", "weeklyPlans"));
            if ("weekly".equals(row.get("kind"))) {
                row.keySet().removeAll(Set.of("result", "sampleIds", "basis"));
            }
            for (String key : List.of("operator", "collectBy", "receiveBy")) {
                if (row.containsKey(key)) row.put(key, "—");
            }
            for (String key : List.of("events", "files", "observations")) {
                if (!(row.get(key) instanceof List<?> entries) || entries.isEmpty()) continue;
                row.put(key, history(row, key).stream().map(entry -> {
                    var copy = new LinkedHashMap<>(entry);
                    copy.put("account", "—");
                    if (actor == null) copy.put("note", "");
                    return copy;
                }).toList());
            }
        }
        return row;
    }

    public static void requireFile(Registry registry, Actor actor, String fileId) {
        require(actor != null, "请先登录后再查看凭证", 403);
        var access = new AccessPolicy(registry, actor);
        for (String kind : List.of("batches", "dossiers")) {
            for (var row : access.rows(kind)) {
                if (!access.visible(kind, row) || !(row.get("files") instanceof List<?> files)) continue;
                for (Object file : files) {
                    if (file instanceof Map<?,?> entry && fileId.equals(entry.get("id"))) return;
                }
            }
        }
        throw new RuleViolation(404, "未找到可查看的凭证");
    }
}
