"""Extract the Dongguan relation and road centerlines from a Geofabrik Guangdong PBF.
Run at repository root. Requires osmium and Shapely. Intermediate data stays in logs/.
"""

from pathlib import Path
import json
import osmium as osm
from shapely.geometry import LineString, mapping
from shapely.ops import polygonize, unary_union

data = "logs/guangdong.osm.pbf"
city = 3464319
relations = {}
source = osm.FileProcessor(data, osm.osm.RELATION)
timestamp = source.header.get("osmosis_replication_timestamp")
for r in source:
    if r.tags.get("boundary") == "administrative":
        relations[r.id] = (
            r.tags.get("name"),
            [m.ref for m in r.members if m.type == "w" and m.role != "inner"],
        )
        if r.id == city:
            wanted = [city] + [m.ref for m in r.members if m.role == "subarea"]
print(timestamp, [relations[k][0] for k in wanted], flush=True)
boundaries = {x for k in wanted for x in relations[k][1]}
ways, roads, water, green = {}, [], [], []
speeds = {"motorway": 85, "trunk": 65, "primary": 48, "secondary": 38, "tertiary": 28}
source = (
    osm.FileProcessor(data).with_locations("flex_mem").with_filter(osm.filter.EntityFilter(osm.osm.WAY))
)
for w in source:
    if len(w.nodes) < 2 or not w.nodes[0].location.valid():
        continue
    a = w.nodes[0]
    if w.id not in boundaries and not (113.4 < a.lon < 114.35 and 22.61 < a.lat < 23.22):
        continue
    h = w.tags.get("highway", "")
    road = h.split("_")[0]
    river = w.tags.get("waterway") in ["river", "canal"] or w.tags.get("natural") == "water"
    park = w.tags.get("landuse") == "forest" or w.tags.get("natural") == "wood"
    if w.id not in boundaries and road not in speeds and not river and not park:
        continue
    pts = [(p.lon, p.lat) for p in w.nodes if p.location.valid()]
    if len(pts) < 2:
        continue
    if w.id in boundaries:
        ways[w.id] = LineString(pts)
    if road in speeds and w.tags.get("access") not in ("no", "private"):
        roads.append([speeds[road] if "_" not in h else 26, pts])
    elif park or river:
        (green if park else water).append(pts)
areas = {}
for k in wanted:
    name, ids = relations[k]
    shape = unary_union(list(polygonize([ways[i] for i in ids])))
    print(name, round(shape.area * 11400, 2))
    areas[name] = mapping(shape)
Path("logs/dg-extract.json").write_text(
    json.dumps(
        dict(date=timestamp, areas=areas, roads=roads, water=water, green=green), ensure_ascii=False
    ),
    encoding="utf8",
)
