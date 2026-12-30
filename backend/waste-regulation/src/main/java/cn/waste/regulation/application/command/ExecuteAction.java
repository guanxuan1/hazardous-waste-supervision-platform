package cn.waste.regulation.application.command;

import cn.waste.regulation.domain.Change;
import java.util.Set;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.Operation;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.repository.RegistryRepository;

public record ExecuteAction(RegistryRepository repository, boolean demoPc) {
    public ExecuteAction(RegistryRepository repository) {
        this(repository, false);
    }

    private static final Set<String> DISPATCH = Set.of("assign", "reassign", "assignMany", "adoptPlan", "setRoute", "rebook");

    public Registry execute(Operation request, Actor actor) {
        return execute(request, actor, null);
    }

    public Registry execute(Operation request, Actor actor, Actor dispatch) {
        boolean useDispatch = dispatch != null && request.action() != null &&
                (("batches".equals(request.key()) && DISPATCH.contains(request.action()))
                || ("dossiers".equals(request.key()) && "dispatchPickup".equals(request.action())));
        Actor position = useDispatch ? dispatch : null;
        return repository.update(actor, position, (state, counters) ->
                new Change(state, counters, request, actor, position).apply(demoPc));
    }
}
