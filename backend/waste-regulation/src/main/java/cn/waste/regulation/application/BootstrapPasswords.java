package cn.waste.regulation.application;

import cn.waste.regulation.domain.model.Actor;
import java.util.Map;

/** Supplies a local, per-account first login secret for pre-existing platform roles only. */
public interface BootstrapPasswords {
    String initial(String account);
    default Map<String,String> demoLogins() { return Map.of(); }
    /** Local aliases accepted at login, including legacy names that must not be listed or autofilled. */
    default Map<String,String> loginAliases() { return Map.of(); }
    /** Public fixture value only. The account service must check it against the active login. */
    default String demoDefault(String account, String alias) { return null; }
    /** Host-bound local preview only. Never send the credential to the browser. */
    default Map<String,String> workspaceAccounts() { return Map.of(); }
    default boolean workspaceDispatcher(Actor operator) { return false; }
    default Actor workspaceDriver() { return null; }
    default String dispatchAccount(Actor operator) { return null; }
    default String workspacePassword(String account) { return null; }
    default void refresh() {}
}
