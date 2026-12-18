package cn.waste.regulation.domain.model;

/** An identity verified by the server. The credential revision is never exposed to clients. */
public record Actor(String id, String type, String account, String name, String phone, String role,
                    String companyId, String company, String zone, long revision, boolean initial) {}
