package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.Values;
import cn.waste.regulation.domain.model.Registry;
import java.util.List;
import java.util.Map;

public record StateResponse(long version, String today, Map<String,List<Map<String,Object>>> data) {
    public static StateResponse from(Registry registry) {
        return new StateResponse(registry.version(), Values.TODAY, registry.data());
    }
}
