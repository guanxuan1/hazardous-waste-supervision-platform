package cn.waste.regulation.domain.model;

import java.util.List;
import java.util.Map;

public record Registry(long version, Map<String,List<Map<String,Object>>> data) {}
