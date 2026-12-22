package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.LabForecast;
import cn.waste.regulation.domain.model.Registry;
import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.AccessPolicy;
import java.util.List;
import java.util.Map;

public record StateResponse(long version, String today, Map<String,List<Map<String,Object>>> data, AccountView current,
                            Map<String,Object> forecast) {
    public static StateResponse from(Registry registry, Actor actor) {
        var visible = AccessPolicy.view(registry, actor);
        return new StateResponse(visible.version(), Values.TODAY, visible.data(), AccountView.from(actor),
                LabForecast.run(visible));
    }
}
