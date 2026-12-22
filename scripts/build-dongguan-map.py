"""Generate an offline SVG and two route matrices for a synthetic test fleet.
Run after extract-dongguan.py. Requires shapely, numpy and scipy.
Geometry and derived routing data © OpenStreetMap contributors, ODbL 1.0.
"""

import json, math
from collections import defaultdict
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra, connected_components
from shapely.geometry import shape, LineString, Point
import shapely as sh

src = json.loads(Path("logs/dg-extract.json").read_text(encoding="utf8"))
areas = {n: shape(a) for n, a in src["areas"].items()}
city = areas.pop("东莞市")
xmin, ymin, xmax, ymax = city.bounds


def xy(p):
    return (
        round(500 + 1220 * (p[0] - (xmin + xmax) / 2), 1),
        round(370 - 1324 * (p[1] - (ymin + ymax) / 2), 1),
    )


def line(points):
    return "M" + " ".join("%g,%g" % xy(p) for p in points)


def outline(g):
    return "".join(line(p.exterior.coords) + "Z" for p in sh.get_parts(g.simplify(0.00038)))


shell = outline(city)
svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 740" width="1000" height="740">',
    "<title>东莞市 · 镇街和主要道路 · © OpenStreetMap contributors · ODbL 1.0</title>",
    '<defs><clipPath id="city"><path d="' + shell + '"/></clipPath></defs>',
    '<rect width="1000" height="740" fill="#e6eef1"/>',
    '<path d="' + shell + '" fill="#f7faf6"/>',
    '<g clip-path="url(#city)">',
]
for key, color in [("green", "#d3e8db"), ("water", "#a7d4e5")]:
    lines = []
    polys = []
    for pts in src[key]:
        g = LineString(pts)
        if g.length < 0.017:
            continue
        coords = g.simplify(0.00032).coords
        (polys if g.is_ring else lines).append(line(coords))
    svg.extend(
        [
            f'<path d="{"".join(polys)}" fill="{color}"/>',
            f'<path d="{"".join(lines)}" fill="none" stroke="{color}" stroke-width="2"/>',
        ]
    )
nodes = {}
links = {}
roads = defaultdict(list)
buffer = city.buffer(0.001)
sh.prepare(buffer)
for speed, pts in src["roads"]:
    g = LineString(pts)
    if not buffer.intersects(g):
        continue
    if speed >= 28 and g.length > 0.00045:
        roads[speed].append(line(g.simplify(0.00023).coords))
    for p, q in zip(pts, pts[1:]):
        a, b = tuple(p), tuple(q)
        if a == b:
            continue
        u = nodes.setdefault(a, len(nodes))
        v = nodes.setdefault(b, len(nodes))
        km = math.hypot((p[0] - q[0]) * 102.5, (p[1] - q[1]) * 110.75)
        links[min(u, v), max(u, v)] = (km, km * 60 / speed)
for speed in sorted(roads):
    color, width = (
        ("#e3c890", 1.8) if speed > 50 else ("#c5d3da", 1.2) if speed > 30 else ("#d6e0e3", 0.7)
    )
    svg.append(f'<path fill="none" stroke="{color}" stroke-width="{width}" d="{"".join(roads[speed])}"/>')
for g in areas.values():
    svg.append(
        '<path d="'
        + outline(g)
        + '" fill="none" stroke="#8fa8b5" stroke-width="1" stroke-dasharray="4 4"/>'
    )
svg.extend(["</g>", f'<path d="{shell}" fill="none" stroke="#527d8a" stroke-width="2.5"/>'])
labels = {}
for n, g in areas.items():
    center = g.centroid if g.contains(g.centroid) else g.representative_point()
    x, y = xy(center.coords[0])
    labels[n] = (x, y)
    label = n.replace("街道", "").removesuffix("镇").replace("园区", "")
    svg.append(
        f'<text x="{x}" y="{y}" font-family="Microsoft YaHei,sans-serif" font-weight="600" text-anchor="middle" font-size="14" fill="#405665" stroke="#fff" stroke-width="3.5" paint-order="stroke">{label}</text>'
    )
svg.extend(
    [
        '<path fill="#315666" d="M952 32l-9 28 9-6 9 6z"/><text x="952" y="26" font-size="14" text-anchor="middle" fill="#315666">N</text>',
        '<path d="M35 671v6h119v-6M94 672v5" fill="none" stroke="#476978" stroke-width="2"/><text x="35" y="665" fill="#476978" font-size="14">10 km</text></svg>',
    ]
)
Path("frontend/public/assets/dongguan.svg").write_text("\n".join(svg), encoding="utf8")
coords = np.array(list(nodes))
idx = tuple(np.array(list(links)).T)
weights = np.array(list(links.values()))
graphs = [csr_matrix((vec, idx), shape=(len(nodes), len(nodes))) for vec in weights.T]
_, comp = connected_components(graphs[0], directed=False)
main = comp == np.bincount(comp).argmax()
pixel = np.array([xy(p) for p in coords])
# Pick separated road nodes inside each town, clear of the printed place labels.
towns = [n for n in areas if n.endswith(("镇", "街道"))] + [
    "松山湖园区",
    "虎门镇",
    "东城街道",
    "寮步镇",
    "长安镇",
    "大朗镇",
    "塘厦镇",
    "常平镇",
    "清溪镇",
    "谢岗镇",
    "厚街镇",
    "大岭山镇",
    "沙田镇",
    "石排镇",
    "凤岗镇",
    "黄江镇",
    "洪梅镇",
    "茶山镇",
]
assert len(towns) == 50 and len(set(towns[:32])) == 32
selected = []
places = []
for town in towns:
    area = areas[town].buffer(-0.001)
    available = np.where(main & sh.contains_xy(area, coords[:, 0], coords[:, 1]))[0]
    assert len(available) > 0, town
    pts = pixel[available]

    def separation(points, scale):
        return np.min(np.linalg.norm((pts[:, None, :] - np.array(points)) / scale, axis=2), axis=1)

    score = np.minimum(1, separation(np.array(list(labels.values())) - [0, 5], [38, 22]))
    if selected:
        score = np.minimum(score, separation(pixel[selected], [54, 51]))
    border = sh.distance(area.boundary, sh.points(coords[available]))
    v = available[np.argmax(score + np.minimum(border, 0.012) * 14)]
    selected.append(v)
    assert city.contains(Point(coords[v]))
    places.append(dict(town=town, lng=coords[v, 0], lat=coords[v, 1]))
print(
    "road nodes",
    len(coords),
    "min spacing",
    min(math.dist(pixel[i], pixel[j]) for i in selected for j in selected if i != j),
    flush=True,
)
# The base demo reserves 0–22. Route vertices share a single index table in both applications.
vertex = {tuple(pixel[k]): 23 + i for i, k in enumerate(selected)}
# Preserve original street curves for the zoomed view without changing stored route IDs.
detail = {}
routes = []
for graph in graphs:
    cost, prev = dijkstra(graph, directed=False, indices=selected, return_predecessors=True)
    matrix = []
    for i, a in enumerate(selected):
        for j, b in enumerate(selected[:i]):
            assert math.isfinite(cost[i, b])
            chain = [b]
            km = mins = 0
            while chain[-1] != a:
                v = chain[-1]
                u = prev[i, v]
                dist, t = links[min(u, v), max(u, v)]
                km += dist
                mins += t
                chain.append(u)
            path = LineString(pixel[chain]).simplify(0.9).coords
            via = [vertex.setdefault(p, 23 + len(vertex)) for p in path]
            first = 0
            for start, end, endpoint in zip(via, via[1:], list(path)[1:]):
                last = first + 1
                while tuple(pixel[chain[last]]) != endpoint:
                    last += 1
                lo, hi = sorted((start, end))
                key = f"{lo}-{hi}"
                if last > first + 1 and key not in detail:
                    curve = LineString(pixel[chain[first : last + 1]]).simplify(0.03).coords
                    inner = list(curve)[1:-1]
                    if inner:
                        detail[key] = inner if start == lo else inner[::-1]
                first = last
            assert via[0] == 23 + j and via[-1] == 23 + i
            matrix.append([round(km, 4), round(mins, 4), via])
    routes.append(matrix)
Path("frontend/public/assets/dongguan-lines.js").write_text(
    "// © OpenStreetMap contributors · ODbL 1.0 · "
    + src["date"]
    + "\nexport default "
    + json.dumps(detail, separators=(",", ":"))
    + "\n",
    encoding="utf8",
)
out = dict(
    date=src["date"],
    credit="© OpenStreetMap contributors · ODbL 1.0",
    places=places,
    points=list(vertex),
    km=routes[0],
    mins=routes[1],
)
Path("backend/waste-regulation/src/main/resources/demo/dongguan-routes.json").write_text(
    json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
)
