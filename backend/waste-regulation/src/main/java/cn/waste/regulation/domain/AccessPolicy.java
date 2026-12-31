package cn.waste.regulation.domain;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;
import cn.waste.regulation.domain.model.Registry;
import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Per-snapshot scope. The workflow still checks the specific action, role and business status. */
public final class AccessPolicy {
    static final String MASK = "***********";
    private static final String ENTERPRISE = "企业经办人", CENTER = "处置员", DRIVER = "驾驶员";
    private static final String DISPATCH = "调度员";
    private static final Set<String> TENANT_ROLES = Set.of(ENTERPRISE, CENTER, DRIVER);
    private static final String DENIED = "当前账号无权办理其他企业或人员的业务";
    private final Registry registry;
    private final Actor actor;
    private final boolean scoped;
    private final boolean branch;
    private final boolean localDispatch;
    private final Set<String> drivers = new HashSet<>();
    private final Set<String> tasks = new HashSet<>();
    private final Set<String> plates = new HashSet<>();

    public static boolean isBranch(Actor actor) {
        return actor != null && "platform".equals(actor.type())
                && Set.of("审批员","核查员","复核员").contains(text(actor.role()));
    }

    AccessPolicy(Registry registry, Actor actor) {
        require(actor != null, "请先登录", 401);
        this.registry = registry;
        this.actor = actor;
        branch = isBranch(actor);
        localDispatch = DISPATCH.equals(actor.role()) && !("platform".equals(actor.type())
                && LoginAccount.cityDispatch(actor.role(),actor.company()) && text(actor.companyId()).isEmpty());
        scoped = localDispatch || TENANT_ROLES.contains(text(actor.role()));
        require(ROLES.contains(text(actor.role())) && !text(actor.account()).isEmpty()
                && !text(actor.id()).isEmpty() && !text(actor.name()).isEmpty(), "请重新登录", 403);
        boolean platform = "platform".equals(actor.type());
        if (platform) {
            if (actor.equals(Actor.demoGrid())) return;
            require(rows("users").stream().anyMatch(u -> actor.id().equals(u.get("id"))
                    && actor.account().equals(u.get("account")) && actor.role().equals(u.get("role"))
                    && (!(scoped || DISPATCH.equals(actor.role())) || (actor.name().equals(u.get("name"))
                    && Objects.equals(actor.company(), u.get("company"))))
                    && "启用".equals(u.get("status"))), "账号或岗位已变更，请重新登录", 403);
            if ("网格员".equals(actor.role())) require(!text(actor.zone()).isEmpty() && !text(actor.company()).isEmpty()
                    && rows("users").stream().anyMatch(u -> actor.id().equals(u.get("id")) && actor.zone().equals(u.get("zone"))
                    && actor.company().equals(u.get("company"))), "请核对责任网格",403);
            if (branch) require(!text(actor.zone()).isEmpty() && rows("users").stream().anyMatch(u ->
                    actor.id().equals(u.get("id")) && actor.zone().equals(u.get("zone"))), "请核对环境局辖区",403);
            if (!scoped) return;
        } else {
            require(scoped && ("employee".equals(actor.type()) || ("company".equals(actor.type())
                    && actor.id().equals(actor.companyId()) && !DRIVER.equals(actor.role()) && !localDispatch)), "账号类型与岗位不符", 403);
        }
        String type = ENTERPRISE.equals(actor.role()) ? "产废企业" : "处置单位";
        require(!text(actor.company()).isEmpty() && rows("companies").stream().anyMatch(org ->
                Objects.equals(actor.companyId(), org.get("id")) && actor.company().equals(org.get("name"))
                && type.equals(org.get("type")) && "正常".equals(org.get("status"))), "所属企业或岗位已变更，请重新登录", 403);

        // Vehicles are assigned through a named driver. A name shared by companies is ambiguous.
        var seen = new HashSet<String>();
        for (var person : rows("people")) {
            if (!DRIVER.equals(person.get("role"))) continue;
            var name=text(person.get("name"));
            if (!seen.add(name)) drivers.remove(name);
            else if (owns(person)) drivers.add(name);
        }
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
        return actor.company().equals(row.get("company")) && (actor.companyId()==null || actor.companyId().isEmpty()
                || row.get("companyId")==null || actor.companyId().equals(row.get("companyId")));
    }

    private boolean related(String kind, Map<String,Object> row) {
        return switch (actor.role()) {
            case ENTERPRISE -> owns(row);
            case CENTER, DISPATCH -> {
                if (CENTER.equals(actor.role()) && owns(row)) yield true;
                if (!receives(row) || "草稿".equals(row.get("status"))) yield false;
                if (!"dossiers".equals(kind)) yield true;
                if (RegulationPolicy.HOLD.equals(row.get("status"))) yield false;
                if (localDispatch) yield "pickup".equals(row.get("kind"));
                yield !"annual".equals(row.get("kind")) || "通过审核".equals(row.get("status"));
            }
            case DRIVER -> actor.name().equals(row.get("driver")) && drivers.contains(actor.name())
                    && (row.get("driverCompany")==null || actor.company().equals(row.get("driverCompany")))
                    && ("batches".equals(kind) || "pickup".equals(row.get("kind")));
            default -> false;
        };
    }

    private boolean receives(Map<?,?> row) {
        return actor.company().equals(row.get("destination")) &&
                (row.get("destinationId")==null || actor.companyId().equals(row.get("destinationId")));
    }

    boolean visible(String kind, Map<String,Object> row) {
        if ("messages".equals(kind) && "d1Read".equals(row.get("kind"))) return actor.id().equals(row.get("ownerId"));
        if ("网格员".equals(actor.role())) return "dossiers".equals(kind) && "gridTask".equals(row.get("kind"))
                && actor.id().equals(row.get("assigneeId")) && actor.company().equals(row.get("grid")) && actor.covers(row.get("zone"));
        if ("dossiers".equals(kind) && Set.of("gridTask","quarterMaterial").contains(text(row.get("kind"))))
            return branch && actor.covers(row.get("zone"));
        if ("dossiers".equals(kind) && "waterPermit".equals(row.get("kind")))
            return ADMIN.equals(actor.role()) || branch && actor.covers(row.get("zone")) || CENTER.equals(actor.role()) && owns(row);
        if ("dossiers".equals(kind) && WaterRecords.isWater(row)) {
            boolean draft="草稿".equals(row.get("status"));
            boolean requested = "审批员".equals(actor.role()) && "pickup".equals(row.get("kind"))
                    && row.containsKey("requestedAt");
            if (draft && !requested && !scoped && !ADMIN.equals(actor.role())) return false;
            if (!scoped && !branch && !ADMIN.equals(actor.role()) && !"pickup".equals(row.get("kind"))) return false;
        }
        if (branch) return switch(kind) {
            case "models" -> "复核员".equals(actor.role());
            case "wastes", "rules" -> true;
            case "companies", "sites", "people", "vehicles", "devices", "contracts", "reagents",
                 "batches", "alerts", "checks", "dossiers", "messages", "reports" -> actor.covers(row.get("zone"));
            default -> false;
        };
        if (!scoped) {
            if (ADMIN.equals(actor.role())) return true;
            if (DISPATCH.equals(actor.role())) return !Set.of("users","logs","messages","reports","interfaces","models").contains(kind);
            return !Set.of("users","messages","reports").contains(kind);
        }
        boolean driver = DRIVER.equals(actor.role());
        return switch (kind) {
            case "wastes", "rules" -> true;
            case "companies" -> actor.company().equals(row.get("name"))
                    || (ENTERPRISE.equals(actor.role()) && "处置单位".equals(row.get("type"))
                    && "正常".equals(row.get("status")));
            case "batches", "dossiers" -> tasks.contains(row.get("id"));
            case "contracts" -> !driver && related(kind, row);
            case "vehicles" -> ENTERPRISE.equals(actor.role()) ? plates.contains(row.get("plate"))
                    : drivers.contains(row.get("driver"));
            case "people" -> owns(row) && (!driver || (DRIVER.equals(row.get("role"))
                    && actor.name().equals(row.get("name"))));
            case "alerts" -> (!driver && owns(row)) || tasks.contains(row.get("batch")) || tasks.contains(row.get("source"));
            case "sites", "devices", "reagents", "checks", "messages", "reports" -> !driver && !localDispatch && owns(row);
            default -> false;
        };
    }

    void requireChange(Change change, Map<String,Object> row) {
        if ("people".equals(change.key) && "submitDriverQualification".equals(change.action)) {
            require(DRIVER.equals(actor.role()) && row != null && visible("people",row),DENIED,403);
            return;
        }
        if (DRIVER.equals(actor.role()) && "dossiers".equals(change.key) && row != null
                && "pickup".equals(row.get("kind")) && !"readNotice".equals(change.action)) {
            require(visible("dossiers",row) && rows("people").stream().anyMatch(p ->
                    visible("people",p) && "正常".equals(p.get("status")) && text(p.get("expiry")).compareTo(TODAY)>=0
                    && (row.get("driverId")==null || row.get("driverId").equals(p.get("id")))),
                    "当前驾驶员资质或任务归属已变化，请刷新核对",403);
        }
        if ("网格员".equals(actor.role())) {
            require("dossiers".equals(change.key) && Set.of("gridReport","gridSubmit","replaceMaterial").contains(change.action)
                    && (row == null || visible(change.key,row)), "仅允许办理本人责任网格的巡查或协查",403);
            return;
        }
        if ("dossiers".equals(change.key) && row!=null && Set.of("gridTask","quarterMaterial").contains(text(row.get("kind")))) {
            require(branch && visible(change.key,row) && Set.of("gridReturn","gridDecide","saveQuarter","readNotice","reviewMaterial","screenMaterial").contains(change.action),
                    "无权修改巡查或核算记录",403);
        }
        if ("readNotice".equals(change.action)) {
            require("dossiers".equals(change.key) && row!=null && visible(change.key,row),DENIED,403);
            return;
        }
        if (branch) {
            if (row != null) require(visible(change.key, row), "该记录不在当前辖区", 403);
            String zone = text(change.fields.get("zone"));
            require(zone.isEmpty() || actor.covers(zone), "不在当前辖区", 403);
            if ("save".equals(change.action))
                change.fields.put("zone", row == null ? actor.jurisdiction() : row.get("zone"));
            String company = text(change.fields.get("company"));
            if (!company.isEmpty()) require(visible("companies", change.get("companies", company, "name")),
                    "企业不在当前辖区", 403);
            String batch = text(change.fields.get("batch"));
            if (!batch.isEmpty()) require(visible("batches", change.get("batches", batch)),
                    "批次不在当前辖区", 403);
            if ("alerts".equals(change.key) && "save".equals(change.action)) {
                String source = text(change.fields.get("source"));
                if (!source.isEmpty()) require(visible("dossiers", change.get("dossiers", source)),
                        "无权关联该单据", 403);
            }
        }
        if ("alerts".equals(change.key) && row!=null && "explain".equals(change.action)
                && "待补证".equals(row.get("status")) && row.containsKey("supplementRole")) {
            require(visible("alerts",row) && AlertWorkflow.maySupplement(change,row),DENIED,403);
            return;
        }
        if (!scoped) return;
        if (localDispatch) {
            requireDispatch(change,row);
            return;
        }
        if ("alerts".equals(change.key) && ENTERPRISE.equals(actor.role())
                && Set.of("explain", "appeal").contains(change.action)) {
            require(row != null && owns(row) && visible("alerts", row), DENIED, 403);
            if (change.fields.containsKey("company")) require(owns(change.fields), DENIED, 403);
            return;
        }
        require(Set.of("sites", "reagents", "messages", "reports", "batches", "dossiers").contains(change.key), DENIED, 403);
        if (row != null) require(visible(change.key, row), DENIED, 403);
        var fields = change.fields;
        // Check both sides of an edit so a client cannot move an existing record between companies.
        if (fields.containsKey("company")) require(actor.company().equals(text(fields.get("company"))), DENIED, 403);
        if (!"save".equals(change.action)) return;
        if (!"dossiers".equals(change.key) && !"batches".equals(change.key)) fields.put("zone",actor.zone());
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

    private void requireDispatch(Change c, Map<String,Object> row) {
        if ("dossiers".equals(c.key)) {
            require(row != null && "pickup".equals(row.get("kind")) && receives(row) && visible(c.key,row)
                    && c.delegatedDispatch() && "dispatchPickup".equals(c.action), DENIED,403);
            requirePlate(text(c.fields.get("plate")));
            return;
        }
        require("vehicles".equals(c.key) || "batches".equals(c.key),DENIED,403);
        if (row!=null) require(visible(c.key,row),DENIED,403);
        if ("vehicles".equals(c.key)) {
            String driver=text(c.fields.getOrDefault("driver",row==null ? "" : row.get("driver")));
            require(drivers.contains(driver),"请选择本单位可唯一匹配的驾驶员",403);
            c.fields.put("zone",actor.zone());
            return;
        }
        if (c.fields.containsKey("destination")) require(actor.company().equals(text(c.fields.get("destination"))),DENIED,403);
        if (row!=null && Set.of("setRoute","reassign").contains(c.action)) requirePlate(text(row.get("plate")));
        requirePlate(text(c.fields.get("plate")));
        if (c.fields.get("ids") instanceof List<?> ids)
            for (Object id : ids) require(tasks.contains(text(id)),DENIED,403);
        if (c.fields.get("assignments") instanceof List<?> assignments)
            for (Object item : assignments) if (item instanceof Map<?,?> fields) {
                require(tasks.contains(text(fields.get("id"))),DENIED,403);
                requirePlate(text(fields.get("plate")));
            }
    }

    private void requirePlate(String plate) {
        if (!plate.isEmpty()) require(rows("vehicles").stream().anyMatch(v->plate.equals(v.get("plate"))
                && visible("vehicles",v)),DENIED,403);
    }

    // Internal solver input only. A center must not propose a foreign truck. Keep its own drivers' existing
    // workloads (including other destinations) so duty, overlap and capacity checks remain authoritative.
    Registry planning() {
        if (!localDispatch) return registry;
        var data=new LinkedHashMap<>(registry.data());
        data.put("vehicles",rows("vehicles").stream().filter(v -> visible("vehicles",v)).toList());
        data.put("batches",rows("batches").stream().filter(b -> tasks.contains(b.get("id"))
                || drivers.contains(b.get("driver"))).toList());
        return new Registry(registry.version(),data);
    }

    public record DispatchScope(Set<String> tasks, List<String> plates) {}

    public static DispatchScope dispatchScope(Registry registry, Actor dispatch) {
        if (dispatch == null) return new DispatchScope(Set.of(), List.of());
        var policy = new AccessPolicy(registry, dispatch);
        require(policy.localDispatch, DENIED, 403);
        return new DispatchScope(Set.copyOf(policy.tasks), policy.rows("vehicles").stream()
                .filter(v -> policy.visible("vehicles", v)).map(v -> text(v.get("plate"))).toList());
    }

    public static Registry forPlanning(Registry registry, Actor actor, List<String> ids) {
        var access=new AccessPolicy(registry,actor);
        if (!access.localDispatch) return access.view();
        for (String id : ids) require(access.tasks.contains(id),"未找到任务",404);
        return access.planning();
    }

    public static Registry view(Registry registry, Actor actor) {
        return new AccessPolicy(registry, actor).view();
    }

    private Registry view() {
        var data = new LinkedHashMap<String,List<Map<String,Object>>>();
        registry.data().forEach((kind, rows) -> data.put(kind, rows.stream()
                .filter(row -> visible(kind, row))
                .map(row -> project(kind, row)).toList()));
        var visible = new Registry(registry.version(), data);
        var links = new BatchLinks(visible);
        BatchIndex.records(visible).forEach(row -> row.put("batchLinks", links.of(row)));
        return visible;
    }

    private Map<String,Object> project(String kind, Map<String,Object> original) {
        var row = new LinkedHashMap<>(original);
        if ("people".equals(kind) && !DRIVER.equals(actor.role()) && !DriverQualifications.reviewer(actor,row))
            row.remove("driverReview");
        if (!branch && "companies".equals(kind)) row.remove("registration");
        if ("batches".equals(kind) && !ENTERPRISE.equals(actor.role())) {
            DispatchTrip.describe(row, rows("batches"));
        }
        // The center's completeness indicator must not count redacted values as absent.
        if ("companies".equals(kind) && !scoped && !branch) {
            row.put("archiveMissing", List.of("name","type","zone","contact","address","phone").stream()
                    .filter(field -> text(original.get(field)).isEmpty()).toList());
        }
        // Demo contacts appear in both the company and personnel archives, sometimes with the same number.
        if (!text(row.get("phone")).isEmpty() && !("dossiers".equals(kind) && WaterRecords.isWater(row)))
            row.put("phone", MASK);
        if ("dossiers".equals(kind) && WaterRecords.isWater(row)) {
            row.remove("detached");
            row.remove("authorizationData");
            row.remove("authorizedBy");
            if (DRIVER.equals(actor.role()) || localDispatch || !(scoped || branch || ADMIN.equals(actor.role())))
                row.keySet().removeAll(Set.of("paperHistory","receiverPhone","driverPhone","driverBasis","handoverBasis"));
            if (!(scoped || branch || ADMIN.equals(actor.role()))) {
                row.keySet().removeAll(Set.of("submissions","phone","address","creditCode","contact","legalPerson","permitNo"));
                var own=TransportFeedback.manages(actor) && row.get("files") instanceof List<?>
                        ? history(row,"files").stream().filter(f->actor.account().equals(f.get("account"))).toList() : List.of();
                row.put("files",own);
            }
            if (DRIVER.equals(actor.role()) || localDispatch) row.remove("submissions");
            if (CENTER.equals(actor.role()) && !owns(row) && row.get("submissions") instanceof List<?>)
                row.put("submissions",history(row,"submissions").stream().filter(this::receives).toList());
        }
        if (scoped && "companies".equals(kind) && !actor.company().equals(row.get("name"))) {
            row.keySet().retainAll(Set.of("id", "name", "type", "zone", "date", "status"));
        }
        if ("companies".equals(kind) && "处置单位".equals(row.get("type")) &&
                (ENTERPRISE.equals(actor.role()) || CENTER.equals(actor.role()))) {
            var latest=WaterPapers.latest(rows("dossiers"),row.get("id"));
            if (latest!=null) row.put("waterTemplate",latest.get("template"));
        }
        if (scoped && "vehicles".equals(kind) && !drivers.contains(row.get("driver"))) {
            row.keySet().removeAll(Set.of("licence", "tracker", "team","meterId"));
        }
        if ("运维员".equals(actor.role()) || DISPATCH.equals(actor.role()))
            row.keySet().removeAll(Set.of("phone","contact","address","legalPerson","creditCode","permitNo"));
        boolean restricted = scoped || DISPATCH.equals(actor.role());
        if ((restricted || "核查员".equals(actor.role())) && "rules".equals(kind) && !row.containsKey("policy")) {
            row.keySet().retainAll(Set.of("id","name","zone","date","status","type","version","value","unit",
                    "industry","process","reagent","lower","upper","confidence","conditions","releaseState",
                    "validFrom","validUntil","warnPct","reviewPct","coverageFactor","riskFactor","trendFactor"));
        }
        if ("alerts".equals(kind)) {
            if (restricted) {
                row.keySet().removeAll(Set.of("statements","evidencePack","evidenceHistory","conclusion",
                        "inspectedBy","reviewedBy"));
                if (ENTERPRISE.equals(actor.role()) && owns(row) && row.containsKey("reviews")) {
                    row.put("reviews", history(row,"reviews").stream().map(review -> map(
                            "time", review.get("time"), "action", review.get("action"),
                            "conclusion", review.get("conclusion"))).toList());
                } else row.remove("reviews");
            } else if (branch) {
                projectInvestigation(row);
            }
        }
        if (scoped || branch) {
            row.keySet().removeAll(Set.of("inspectedBy","reviewedBy","determinedBy","priorPolicies"));
            if (row.get("permitCheck") instanceof Map<?,?> entry) {
                var permit=RegulationPolicy.mapFrom(entry);
                permit.remove("by");
                row.put("permitCheck",permit);
            }
            // Proposals can include tasks and samples from other companies.
            row.keySet().removeAll(Set.of("dispatchDecision", "plannedRoute", "weeklyPlans"));
            if ("weekly".equals(row.get("kind"))) {
                row.keySet().removeAll(Set.of("result", "sampleIds", "basis"));
            }
            for (String key : List.of("operator", "verifiedBy", "collectBy", "receiveBy", "handoverBy")) {
                if (row.containsKey(key)) row.put(key, "—");
            }
        }
        if (scoped || branch || (restricted && ("alerts".equals(kind) || "batches".equals(kind)))) {
            for (String key : List.of("events", "files", "observations", "billHistory")) {
                if (!(row.get(key) instanceof List<?> entries) || entries.isEmpty()) continue;
                row.put(key, history(row, key).stream().map(entry -> {
                    var copy = new LinkedHashMap<>(entry);
                    copy.put("account", "—");
                    copy.remove("operatorAccount");
                    if (restricted && "alerts".equals(kind)) copy.put("note", "");
                    if (restricted && "observations".equals(key)) {
                        copy.remove("coefficientSnapshot");
                        if (copy.get("check") instanceof Map<?,?> check) {
                            var summary = new LinkedHashMap<>(check);
                            summary.keySet().removeAll(Set.of("parameters", "historySamples", "riskSources", "readings"));
                            copy.put("check", summary);
                        }
                    }
                    return copy;
                }).toList());
            }
        }
        if (ENTERPRISE.equals(actor.role())) row.keySet().removeAll(Set.of("transferList","transferHistory","transferIssues"));
        if (scoped || branch) row.keySet().removeAll(Set.of("dispatchHistory","routeSummary"));
        if ("网格员".equals(actor.role())) row.keySet().retainAll(Set.of("id","date","name","kind","zone","status","grid",
                "task","location","facts","occurredAt","correction","firstReportDay","files","mode","submissionsCount"));
        if (!DRIVER.equals(actor.role())) {
            row.remove("routeNotice");
            if (scoped || branch) row.keySet().removeAll(Set.of("routeNotices","routePlan","departFrom","stationDepartures"));
            if (!TransportFeedback.manages(actor)) row.keySet().removeAll(Set.of("positionLog","siteCheckIn","factoryCheckIn"));
        } else if (row.get("positionLog") instanceof List<?>) {
            row.put("positionLog",history(row,"positionLog").stream().filter(p ->
                actor.name().equals(p.get("driver")) && Objects.equals(row.get("tripNo"),p.get("tripNo"))).toList());
        }
        WaterMaterials.project(actor,kind,row);
        return row;
    }

    // A citywide investigation can include comparison batches outside the reviewing branch.
    private void projectInvestigation(Map<String,Object> row) {
        projectSamples(row);
        for (String key : List.of("reviews", "statements", "evidenceHistory")) {
            if (!(row.get(key) instanceof List<?>)) continue;
            row.put(key, history(row, key).stream().map(item -> {
                var copy = new LinkedHashMap<>(item);
                copy.remove("account");
                if ("evidenceHistory".equals(key)) return branchSamples(copy);
                projectSamples(copy);
                return copy;
            }).toList());
        }
    }

    private void projectSamples(Map<String,Object> row) {
        if (row.get("evidencePack") instanceof Map<?,?> pack && pack.containsKey("samples")) {
            row.put("evidencePack", branchSamples(RegulationPolicy.mapFrom(pack)));
        }
    }

    private Map<String,Object> branchSamples(Map<String,Object> pack) {
        if (pack.get("samples") instanceof List<?>) {
            pack.put("samples", history(pack, "samples").stream().filter(sample -> rows("batches").stream()
                    .anyMatch(b -> Objects.equals(b.get("id"), sample.get("id")) && visible("batches", b))).toList());
        }
        return pack;
    }

    public static void requireFile(Registry registry, Actor actor, String fileId) {
        var access = new AccessPolicy(registry, actor);
        for (String kind : List.of("batches", "dossiers")) {
            for (var row : access.rows(kind)) {
                if (!access.visible(kind, row) || !(row.get("files") instanceof List<?> files)) continue;
                if ("dossiers".equals(kind) && WaterRecords.isWater(row)
                        && !(access.scoped || access.branch || ADMIN.equals(actor.role()))) {
                    if (TransportFeedback.manages(actor) && files.stream().anyMatch(f -> f instanceof Map<?,?> e
                            && fileId.equals(e.get("id")) && actor.account().equals(e.get("account")))) return;
                    continue;
                }
                for (Object file : files) {
                    if (file instanceof Map<?,?> entry && fileId.equals(entry.get("id"))) return;
                }
                if ("dossiers".equals(kind) && !DRIVER.equals(actor.role()) && !access.localDispatch
                        && row.get("submissions") instanceof List<?> versions) {
                    for (Object v : versions) if (v instanceof Map<?,?> version &&
                            (!CENTER.equals(actor.role()) || access.receives(version)) && version.get("files") instanceof List<?> originals)
                        for (Object f : originals) if (f instanceof Map<?,?> original && fileId.equals(original.get("id"))) return;
                }
            }
        }
        throw new RuleViolation(404, "未找到可查看的凭证");
    }
}
