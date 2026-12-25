package cn.waste.regulation.domain.repository;

import cn.waste.regulation.domain.model.Actor;

import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** An applicant has no Actor or registry session until the separate admission transaction succeeds. */
public interface RegistrationRepository {
    List<String> registrationZones();
    Map<String,Object> applyRegistration(Map<String,Object> form, String hash, boolean recovery);
    Map<String,Object> registrationProgress(String id, Predicate<String> check, Map<String,Object> changes);
    List<Map<String,Object>> pendingRegistrations(Actor actor);
    Map<String,Object> reviewRegistration(Actor actor, String id, int revision, String decision, String note);
}
