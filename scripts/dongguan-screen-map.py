"""Style the same ODbL vector features for the full-screen dispatch view."""

from pathlib import Path
import re

assets = Path("frontend/public/assets")
src = (assets / "dongguan.svg").read_text(encoding="utf8")
outline = re.search(r'<clipPath id="city"><path d="([^"]+)"', src)[1]
layers = src[src.index("<g clip-path") : src.index("</g>") + 4]
labels = [t for t in re.findall("<text .*?</text>", src) if "font-family" in t]
for original, new in {
    "#d3e8db": "#164447",
    "#a7d4e5": "#0b2640",
    "#d6e0e3": "#1d4859",
    "#c5d3da": "#295467",
    "#e3c890": "#356b7b",
    "#8fa8b5": "#76afba",
    'stroke-dasharray="4 4"': 'stroke-dasharray="4 3" opacity=".68"',
}.items():
    layers = layers.replace(original, new)
texts = (
    "\n".join(labels)
    .replace("#405665", "#c1dce5")
    .replace("#fff", "#0c2b38")
    .replace('font-size="14"', 'font-size="15"')
)
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 740" width="1000" height="740">
<title>东莞市调度底图 · © OpenStreetMap contributors · ODbL 1.0</title>
<defs>
<path id="edge" d="{outline}"/><clipPath id="city"><use xlink:href="#edge"/></clipPath>
<linearGradient id="land" x2=".48" y2="1"><stop stop-color="#154354"/><stop offset="1" stop-color="#102c41"/></linearGradient>
<linearGradient id="rim" x2="1" y2=".4"><stop stop-color="#40879b"/><stop offset=".45" stop-color="#66d8d9"/><stop offset="1" stop-color="#547fbb"/></linearGradient>
</defs>
<g stroke-linejoin="round">
<use xlink:href="#edge" transform="translate(0 10)" fill="#102a40" stroke="#224361" stroke-width="2"/>
<use xlink:href="#edge" transform="translate(0 5)" fill="#145065" stroke="#2c687b" stroke-width="1.6"/>
<use xlink:href="#edge" fill="url(#land)" stroke="#5bb8cb" stroke-width="7" stroke-opacity=".23"/>
{layers}
<use xlink:href="#edge" fill="none" stroke="url(#rim)" stroke-width="2.6"/>
</g>
{texts}
<path d="M34 665v7h119v-7M93 666v6" stroke="#82aab9" fill="none" stroke-width="2"/>
<text x="34" y="658" font-size="15" fill="#9cbaca">10 km</text>
</svg>"""
(assets / "dongguan-screen.svg").write_text(svg, encoding="utf8")
