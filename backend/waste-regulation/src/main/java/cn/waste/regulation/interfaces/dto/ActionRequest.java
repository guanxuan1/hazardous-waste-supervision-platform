package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.model.Operation;
import java.util.Map;
import static cn.waste.regulation.domain.Values.require;

public record ActionRequest(Object version, String account, String role, String action, String key,
                            String id, Map<String,Object> fields) {
    public Operation operation() {
        require(version instanceof Integer || version instanceof Long, "请携带有效的记录版本", 409);
        require(fields == null || fields.size() <= 40, "提交字段过多");
        return new Operation(((Number)version).longValue(), account, role, action, key, id, fields);
    }
}
