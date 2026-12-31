package cn.waste.regulation.domain.repository;

import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import java.util.Map;
import java.util.function.BiFunction;

public interface RegistryRepository {
    Registry read();
    Registry readForState(Actor actor);
    Registry update(Actor actor, Actor dispatch, BiFunction<Registry, Map<String,Integer>, Change> action);
    Evidence file(String id);
    Map<String,Object> qualification(Actor actor, String personId, String applicationId);
}
