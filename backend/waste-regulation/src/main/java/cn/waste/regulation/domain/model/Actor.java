package cn.waste.regulation.domain.model;

import java.util.List;

/** An identity verified by the server. The credential revision is never exposed to clients. */
public record Actor(String id, String type, String account, String name, String phone, String role,
                    String companyId, String company, String zone, long revision, boolean initial,
                    boolean dongguanReviewer) {
    public static final String GRID_DEMO_ID = "D1-LOCAL-GRID";
    public static Actor demoGrid() {
        return new Actor(GRID_DEMO_ID, "platform", "d1-grid", "东莞巡查岗", "", "网格员", "", "东莞市第一网格", DONGGUAN, 1L, false);
    }

    public static final String DONGGUAN = "东莞市";
    // Historical fixture labels stay on the records. No other jurisdiction is implied by the city name.
    public static final List<String> DEMO_ZONES = List.of(DONGGUAN, "东部园区", "西部园区", "北部园区");

    public Actor(String id, String type, String account, String name, String phone, String role,
                 String companyId, String company, String zone, long revision, boolean initial) {
        this(id, type, account, name, phone, role, companyId, company, zone, revision, initial, false);
    }

    public List<String> reviewZones() {
        return dongguanReviewer ? DEMO_ZONES : List.of(zone);
    }

    public String jurisdiction() {
        return dongguanReviewer ? DONGGUAN : zone;
    }

    public boolean covers(Object value) {
        return value instanceof String name && !name.isBlank() && (dongguanReviewer ? DEMO_ZONES.contains(name) : name.equals(zone));
    }
}
