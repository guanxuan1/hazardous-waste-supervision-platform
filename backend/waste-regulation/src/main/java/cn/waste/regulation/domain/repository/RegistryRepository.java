package cn.waste.regulation.domain.repository;

import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Evidence;
import cn.waste.regulation.domain.model.Registry;
import java.util.Map;
import java.util.function.BiFunction;

public interface RegistryRepository {
    Registry read();
    Registry preview();
    Registry update(Actor actor, BiFunction<Registry, Map<String,Integer>, Change> action);
    Evidence file(String id);
}
