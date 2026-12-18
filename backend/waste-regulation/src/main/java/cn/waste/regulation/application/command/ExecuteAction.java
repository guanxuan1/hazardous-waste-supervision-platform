package cn.waste.regulation.application.command;

import cn.waste.regulation.domain.Change;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Operation;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.repository.RegistryRepository;

public record ExecuteAction(RegistryRepository repository) {
    public Registry execute(Operation request, Actor actor) {
        return repository.update(actor, (state, counters) -> new Change(state, counters, request, actor).apply());
    }
}
