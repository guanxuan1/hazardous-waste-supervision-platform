package cn.waste.regulation.domain.model;

import java.util.Map;

/** account selects an enabled demonstration identity; this is not an authentication credential. */
public record Operation(long version, String account, String role, String action, String key, String id,
                        Map<String,Object> fields) {}
