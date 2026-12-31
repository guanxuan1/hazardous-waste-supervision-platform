package cn.waste.regulation.application.query;

import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.BatchTrace;
import cn.waste.regulation.domain.LabForecast;
import cn.waste.regulation.domain.LoadOptimizer;
import java.util.List;
import java.util.Map;
import cn.waste.regulation.domain.repository.RegistryRepository;
import static cn.waste.regulation.domain.Values.require;
import static cn.waste.regulation.domain.Values.ADMIN;

public record ReadRegistry(RegistryRepository repository) {
    public Registry state() {
        return repository.read();
    }

    public Registry state(Actor actor) {
        return repository.readForState(actor);
    }

    public Map<String,Object> qualification(Actor actor, String personId, String applicationId) {
        return repository.qualification(actor,personId,applicationId);
    }

    private Registry visible(Actor actor) {
        return AccessPolicy.view(state(), actor);
    }

    public Map<String,Object> trace(Actor actor, String ref) {
        return BatchTrace.lookup(visible(actor), ref);
    }

    public Map<String,Object> forecast(Actor actor) {
        return LabForecast.run(visible(actor));
    }

    public Map<String,Object> optimize(Actor actor, Actor dispatch, List<String> ids, Map<String,Object> options) {
        var registry = state();
        // Keep city-wide read-only planning. Western jobs use the same fleet for preview and confirmation.
        if (dispatch != null && (Boolean.TRUE.equals(options.get("manual")) ||
                (!ids.isEmpty() && AccessPolicy.dispatchScope(registry, dispatch).tasks().containsAll(ids)))) {
            actor = dispatch;
        }
        if (Boolean.TRUE.equals(options.get("manual"))) {
            require(actor != null && ("调度员".equals(actor.role()) || ADMIN.equals(actor.role())),
                    "请由调度员核对车辆", 403);
            require(ids.size() == 1, "手动选车请指定一笔任务");
            return LoadOptimizer.manualOptions(AccessPolicy.forPlanning(registry,actor,ids), ids.getFirst());
        }
        return LoadOptimizer.run(AccessPolicy.forPlanning(registry, actor, ids), ids, options);
    }

    public Evidence download(String id) {
        require(id.matches("[a-f0-9]{32}"), "找不到该凭证", 404);
        Evidence file = repository.file(id);
        file.verify();
        return file;
    }
}
