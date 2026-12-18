package cn.waste.regulation.domain.repository;

import cn.waste.regulation.domain.model.Actor;
import cn.waste.regulation.domain.model.LoginAccount;

import java.util.List;
import java.util.Set;
import java.util.function.Function;

/** Credentials are separate from the business snapshots, revisions and downloadable records. */
public interface AccountRepository {
    LoginAccount findLogin(String normalizedAccount);
    LoginAccount resolveLogin(String id, long revision);
    Set<String> configuredPlatforms();
    List<Actor> employees(Actor actor);

    /** Re-read the actor and its permissions under the same writer lock as the mutation and audit. */
    Actor changeAccount(Actor actor, Function<LoginAccount, LoginAccount> change);
}
