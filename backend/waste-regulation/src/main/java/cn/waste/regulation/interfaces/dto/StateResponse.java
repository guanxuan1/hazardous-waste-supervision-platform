package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.AccessPolicy;
import java.util.List;
import java.util.Map;

public record StateResponse(long version, String today, Map<String,List<Map<String,Object>>> data, AccountView current) {
    public static StateResponse from(Registry registry, Actor actor) {
        return new StateResponse(registry.version(), Values.TODAY, AccessPolicy.view(registry, actor).data(), AccountView.from(actor));
    }
}
