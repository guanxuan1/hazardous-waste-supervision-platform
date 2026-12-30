package cn.waste.regulation.interfaces.dto;

import cn.waste.regulation.domain.model.Actor;

/** Public details for the signed-in user or an employee managed by that user. */
public record AccountView(String id, String type, String account, String name, String phone,
                          String role, String companyId, String company, String zone, boolean initial) {
    public static AccountView from(Actor actor) {
        if (actor == null) return null;
        return new AccountView(actor.id(), actor.type(), actor.account(), actor.name(), actor.phone(),
                actor.role(), actor.companyId(), actor.company(), actor.jurisdiction(), actor.initial());
    }
}
