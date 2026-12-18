package cn.waste.regulation.application;

/** Supplies a local, per-account first login secret for pre-existing platform roles only. */
public interface BootstrapPasswords {
    String initial(String account);
    default void refresh() {}
}
