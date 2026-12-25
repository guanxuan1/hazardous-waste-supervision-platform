package cn.waste.regulation.application;

import java.util.Map;

/** Supplies a local, per-account first login secret for pre-existing platform roles only. */
public interface BootstrapPasswords {
    String initial(String account);
    default Map<String,String> demoLogins() { return Map.of(); }
    /** Local aliases accepted at login, including legacy names that must not be listed or autofilled. */
    default Map<String,String> loginAliases() { return Map.of(); }
    /** Public fixture value only. The account service must check it against the active login. */
    default String demoDefault(String account, String alias) { return null; }
    default void refresh() {}
}
