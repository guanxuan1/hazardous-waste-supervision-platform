package cn.waste.regulation.domain.model;

import java.util.Map;
import static cn.waste.regulation.domain.Values.require;

/** Optional client identity is only a consistency check for forms opened before an account switch. */
public record Operation(long version, String account, String role, String action, String key, String id,
                        Map<String,Object> fields) {
    public void verifyActor(Actor actor) {
        require(actor != null, "请先登录后再办理", 403);
        require((account == null || account.equals(actor.account())) && (role == null || role.equals(actor.role())),
                "登录账号或岗位已变更，请刷新后重新办理", 403);
    }
}
