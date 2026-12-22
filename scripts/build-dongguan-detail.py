"""Build offline Dongguan vector layers after extract-dongguan.py (same Guangdong PBF).
© OpenStreetMap contributors, ODbL 1.0. No network access at runtime.
Features are [category, name, flat xy in 1/100 map units]. Fine tiles wrap
features with a stable id so a road spanning multiple tiles is drawn only once.
"""

import json
from collections import Counter, defaultdict
from pathlib import Path
import osmium as osm
import shapely as sh
from shapely.geometry import LineString, shape

data = "logs/guangdong.osm.pbf"
out = Path("frontend/public/assets/dongguan")
out.mkdir(parents=True, exist_ok=True)
src = json.loads(Path("logs/dg-extract.json").read_text(encoding="utf8"))
areas = {n: shape(a) for n, a in src["areas"].items()}
city = areas.pop("东莞市")
xmin, ymin, xmax, ymax = city.bounds
sh.prepare(city)
buffer = city.buffer(0.003)
sh.prepare(buffer)
base, mids, local, roads = [], [], defaultdict(list), defaultdict(list)
count, names = Counter(), defaultdict(set)
serial = 0


def pos(x, y):
    return [
        round(50000 + 122000 * (x - (xmin + xmax) / 2)),
        round(37000 - 132400 * (y - (ymin + ymax) / 2)),
    ]


def add(k, name, coords, level):
    global serial
    if not coords:
        return
    item = [k, name, coords]
    count[k] += 1
    if name:
        names[k].add(name)
    if level == 0:
        base.append(item)
    elif level == 1:
        mids.append(item)
    else:
        serial += 1
        x, y = coords[::2], coords[1::2]
        for i in range(min(x) // 12500, max(x) // 12500 + 1):
            for j in range(min(y) // 12500, max(y) // 12500 + 1):
                if 0 <= i < 8 and 0 <= j < 6:
                    local[(i, j)].append([serial, item])


def line(k, name, g, level, epsilon=0.000008):
    coords = []
    for x, y in g.simplify(epsilon, preserve_topology=False).coords:
        point = pos(x, y)
        if point != coords[-2:]:
            coords.extend(point)
    if len(coords) > 3:
        add(k, name, coords, level)


for label, geom in [("东莞市", city), *areas.items()]:
    for part in sh.get_parts(geom):
        line("city" if geom is city else "district", "", part.exterior, 0, 0.00003)
    if geom is not city:
        p = geom.centroid if geom.contains(geom.centroid) else geom.representative_point()
        add("town", label, pos(p.x, p.y), 0)


def title(t):
    v = (t.get("name:zh-Hans") or t.get("name:zh") or t.get("name") or "").strip()
    return v if len(v) <= 28 and not v.isdigit() else ""


def poi(t, x, y):
    name = title(t)
    if not name or not sh.contains_xy(city, x, y):
        return
    a = t.get("amenity", "")
    rail = t.get("railway", "")
    place = t.get("place", "")
    if place in {"village", "neighbourhood", "hamlet", "quarter", "suburb", "locality", "island"}:
        k, l = "village", 0
    elif rail in {"station", "halt"} or a in {"bus_station", "ferry_terminal"}:
        k, l = "station", 0
    elif a in {"hospital", "clinic", "pharmacy"}:
        k, l = "medical", 1 if a == "hospital" else 2
    elif a in {"school", "university", "college", "kindergarten", "library"}:
        k, l = "school", 1
    elif t.get("natural") in {"peak", "water", "bay", "beach"} or t.get("leisure") in {
        "park",
        "nature_reserve",
        "stadium",
        "garden",
    }:
        k, l = "park", 0
    elif (
        a
        in {
            "townhall",
            "police",
            "fire_station",
            "post_office",
            "community_centre",
            "courthouse",
            "marketplace",
            "place_of_worship",
        }
        or t.get("tourism") in {"attraction", "museum", "viewpoint", "theme_park"}
        or t.get("historic")
    ):
        k, l = "public", 1
    elif (
        t.get("landuse") in {"industrial", "residential", "commercial", "retail"}
        or t.get("industrial")
        or t.get("man_made") == "works"
    ):
        k, l = "estate", 1
    elif t.get("highway") == "bus_stop" or t.get("public_transport") or rail == "subway_entrance":
        k, l = "bus", 2
    elif (
        a
        in {
            "fuel",
            "charging_station",
            "parking",
            "bank",
            "restaurant",
            "cafe",
            "fast_food",
            "cinema",
            "theatre",
        }
        or t.get("shop")
        or t.get("tourism")
        or t.get("building")
        or t.get("office")
    ):
        k, l = "poi", 2
    else:
        return
    add(k, name, pos(x, y), l)


source = osm.FileProcessor(data, osm.osm.NODE).with_filter(
    osm.filter.KeyFilter("name", "name:zh", "name:zh-Hans")
)
assert src["date"] == source.header.get("osmosis_replication_timestamp")
for node in source:
    if xmin <= node.lon <= xmax and ymin <= node.lat <= ymax:
        poi(node.tags, node.lon, node.lat)
print("nodes", count, flush=True)
classes = {
    "motorway": "motorway",
    "trunk": "trunk",
    "primary": "primary",
    "secondary": "secondary",
    "tertiary": "tertiary",
    "unclassified": "street",
    "residential": "street",
    "living_street": "street",
    "service": "service",
    "pedestrian": "service",
    "track": "path",
    "cycleway": "path",
    "footway": "path",
    "steps": "path",
    "path": "path",
}
source = (
    osm.FileProcessor(data).with_locations("flex_mem").with_filter(osm.filter.EntityFilter(osm.osm.WAY))
)
for w in source:
    if len(w.nodes) < 2 or not w.nodes[0].location.valid():
        continue
    a = w.nodes[0]
    if not (113.4 < a.lon < 114.35 and 22.61 < a.lat < 23.22):
        continue
    t = w.tags
    h = t.get("highway", "")
    road = classes.get(h.removesuffix("_link"))
    land = t.get("landuse")
    natural = t.get("natural")
    if road:
        k = "link" if h.endswith("_link") else road
    elif t.get("railway") in ("rail", "light_rail", "subway"):
        k = "rail"
    elif natural == "water" or land in ("reservoir", "basin") or t.get("waterway") == "riverbank":
        k = "water"
    elif t.get("waterway") in ("river", "canal", "stream", "drain"):
        k = "river"
    elif (
        land in ("forest", "grass", "meadow", "orchard", "farmland", "recreation_ground")
        or natural in ("wood", "scrub", "grassland", "wetland")
        or t.get("leisure") in ("park", "garden", "golf_course", "nature_reserve", "pitch")
    ):
        k = "green"
    elif t.get("building"):
        k = "building"
    elif land in ("industrial", "retail", "commercial", "residential", "construction"):
        k = "block"
    elif title(t):
        k = "label"
    else:
        continue
    coords = [(p.lon, p.lat) for p in w.nodes if p.location.valid()]
    if len(coords) < 2:
        continue
    g = LineString(coords)
    if not buffer.intersects(g):
        continue
    name = title(t)
    if road:
        if t.get("area") != "yes":
            roads[
                (k, name or (t.get("ref", "") if k in ("motorway", "primary", "trunk") else ""))
            ].append(g)
        continue
    if name and (g.is_closed or k == "label"):
        p = g.centroid
        poi(t, p.x, p.y)
    if k == "label":
        continue
    if k not in ("rail", "river") and not g.is_closed:
        continue
    level = (
        2 if k == "building" else 0 if k == "rail" or g.length > 0.025 else 1 if g.length > 0.004 else 2
    )
    line(k, name if k in ("river", "rail") else "", g, level)
for (k, name), parts in sorted(roads.items()):
    level = 2 if k in ("service", "path") else 1 if k in ("street", "link") else 0
    for g in sh.get_parts(sh.line_merge(sh.MultiLineString(parts))):
        line(k, name, g, level)


def write(key, items):
    encoded = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
    (out / (key + ".js")).write_text(
        "// © OpenStreetMap contributors · ODbL 1.0 · "
        + src["date"]
        + "\nexport default "
        + encoded
        + "\n",
        encoding="utf8",
    )


write("city", base)
write("streets", mids)
for i in range(8):
    for j in range(6):
        write(f"{i}-{j}", local[i, j])
print(count, {k: len(v) for k, v in names.items()})
print("unique road names", len(set.union(*(names[k] for k in classes.values()))))
print("total bytes", sum(p.stat().st_size for p in out.glob("*.js")))
