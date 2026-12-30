package cn.waste.regulation.domain;

import java.util.*;
import static cn.waste.regulation.domain.Values.*;

/** Deterministic local estimates. Archival coordinates, never an external routing or telematics service. */
final class DispatchRoute {
    private DispatchRoute() {}

    static int minutes(String time) {
        return Integer.parseInt(time.substring(0,2))*60 + Integer.parseInt(time.substring(3,5));
    }

    private static String clock(int m) {
        return String.format(Locale.ROOT, "%02d:%02d",m/60,m%60);
    }

    private static Map<String,Object> location(Change c, Map<String,Object> r, boolean depot) {
        if (!depot && !text(r.get("stationId")).isEmpty()) {
            var site=c.rows("sites").stream().filter(s->s.get("id").equals(r.get("stationId"))
                    && Objects.equals(s.get("company"),r.get("company")) && located(s)).findFirst();
            if (site.isPresent()) return site.get();
        }
        return c.rows("companies").stream().filter(s->Objects.equals(s.get("name"),r.get(depot?"destination":"company")))
                .findFirst().orElse(Map.of());
    }

    private static boolean located(Map<String,Object> site) {
        return !text(site.get("latitude")).isBlank() && !text(site.get("longitude")).isBlank();
    }

    private static double distance(Map<String,Object> left,Map<String,Object> right) {
        double lat=decimal(left.get("latitude")).doubleValue();
        double other=decimal(right.get("latitude")).doubleValue();
        double lon=decimal(right.get("longitude")).doubleValue()-decimal(left.get("longitude")).doubleValue();
        return 111.195*Math.hypot(other-lat,lon*Math.cos(Math.toRadians((lat+other)/2)));
    }

    static Map<String,Object> describe(Change c,List<Map<String,Object>> rows,Map<String,Object> vehicle) {
        int start=minutes(text(vehicle.getOrDefault("availableFrom","")).isEmpty()?"00:00":text(vehicle.get("availableFrom")));
        int end=minutes(text(vehicle.getOrDefault("availableTo","")).isEmpty()?"24:00":text(vehicle.get("availableTo")));
        var depot=location(c,rows.getFirst(),true);
        boolean known=located(depot);
        var prev=depot;
        var order=new ArrayList<Map<String,Object>>();
        double km=0;
        int t=start, departure=-1;
        for (var row:rows) {
            require(!Boolean.TRUE.equals(row.get("roadBlocked")),"本站道路受限，请重新编排",409);
            String interval=WaterTrips.slot(row);
            WaterForms.checkSlot(text(row.get("workSlot")));
            int from=minutes(interval), to=minutes(interval.substring(6));
            var site=location(c,row,false);
            known &= located(site);
            // Where a location is unavailable, allow manual single-site dispatch. Never rank it as 0 km.
            double leg=located(prev) && located(site)?distance(prev,site):0;
            int travel=(int)Math.ceil(leg*1.5);
            km+=leg;
            if (departure<0) departure=Math.max(start,from-travel);
            t=Math.max(from,t+travel);
            require(t<=to && t<=end,"当前站序预计超出作业时段，请重排或改期",409);
            order.add(map("manifest",row.get("id"),"position",order.size()+1,"eta",clock(t)));
            t+=10;
            prev=site;
        }
        if (located(prev) && located(depot)) {
            double returnKm=distance(prev,depot);
            km+=returnKm;
            t+=(int)Math.ceil(returnKm*1.5);
        }
        require(t<=end,"预计返厂时间超出可用工时，请核对车辆排班",409);
        return map("plate",vehicle.get("plate"),"driver",vehicle.get("driver"),"order",order,"simulated",true,
                "km",known?Math.round(km*10)/10d:null,"minutes",t-departure,"returnTime",clock(t));
    }
}
