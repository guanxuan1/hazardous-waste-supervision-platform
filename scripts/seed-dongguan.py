"""Build the isolated Dongguan scenario from synthetic records. No live DB input."""

import json
from pathlib import Path

root = Path("backend/waste-regulation/src/main/resources/demo")
data = json.loads((root / "state.json").read_text(encoding="utf8"))
routes = json.loads((root / "dongguan-routes.json").read_text(encoding="utf8"))
locations = routes["places"]
today = "2026-12-17"
first = [
    next(i for i, p in enumerate(locations[:47]) if p["town"] == town)
    for town in "大朗镇 厚街镇 石碣镇 黄江镇 虎门镇 石龙镇 常平镇 长安镇 石排镇 樟木头镇 沙田镇 东城街道".split()
]
order = first + [i for i in range(47) if i not in first] + [47, 48, 49]
zones = ["东部园区", "西部园区", "北部园区"]
industries = "新材料 检测技术 电子科技 生物技术 精密制造 环境检测 光电科技 模具制品 医药研发 材料检测 电子元件 表面处理".split()
brands = "穗澜 铂溪 知桐 瑞栖 岚珂 锐沅 云弦 青禾 星屿 瀚林 霁川 泓珏 锦栎 霖峤 远沐 铭舟 楚澄 泰芃 柏岑 澜硕 尚棠 昕桥 知砚 芯朗 粤汀 绿珑 银沛 卓麟 洛源 鹏柯 景霖 志岳 晖拓 臻皓 云琢 翰澈 树熙 朗岚 浩郁 宇澜 嘉朗 星洛 德沣 诺川 智源 明栎 泓杉".split()
names = ["东莞" + b + industries[i % 12] + "（模拟）" for i, b in enumerate(brands)] + [
    "东莞东部处理中心（模拟）",
    "东莞西部处理中心（模拟）",
    "东莞北部处理中心（模拟）",
]
assert len(set(names)) == 50


def zone(i):
    if i < 12:
        return i % 3
    if i >= 47:
        return i - 47
    p = order[i]
    return min(range(3), key=lambda k: routes["km"][(47 + k) * (46 + k) // 2 + p][0])


def uid(prefix, i):
    return f"{prefix}-2612-{i:03d}"


def phone(i):
    return f"0769-0000-{i+1:04d}"


replace = {}
for j, old in enumerate(data["companies"]):
    i = j if j < 12 else j + 35
    replace[old["name"]] = names[i]
    replace[old["phone"]] = phone(i)
for j, v in enumerate(data["vehicles"]):
    replace[v["plate"]] = f"粤S·T{j+1:04d}"


def update(x):
    if isinstance(x, dict):
        return {k: update(v) for k, v in x.items()}
    if isinstance(x, list):
        return list(map(update, x))
    if isinstance(x, str):
        for k, v in replace.items():
            x = x.replace(k, v)
    return x


data = update(data)
companies = data["companies"]
for i, k in enumerate(order):
    place = locations[k]
    place["name"] = names[i]
    if i < 12 or i >= 47:
        c = companies[i if i < 12 else i - 35]
    else:
        c = dict(
            companies[i % 12],
            id=uid("QY", i + 4),
            contact=f"测试经办{i+1:02}",
            name=names[i],
            phone=phone(i),
        )
        companies.append(c)
    c.update(
        zone=zones[zone(i)],
        address=f"东莞市{place['town']} · 模拟产业区 {i+1:02} 号",
        town=place["town"],
        longitude=place["lng"],
        latitude=place["lat"],
        scenario="dongguan",
        industry=industries[i % 12] if i < 47 else "集中处理",
    )
    if i < 12 or i >= 47:
        continue
    old = i % 12
    base = dict(company=names[i], zone=c["zone"])
    level = 32 + (i * 19) % 52
    water = round(10 + i * 1.2, 1)
    site = dict(
        data["sites"][old],
        **base,
        id=uid("CD", i + 1),
        storage=f"ZC-{i+1:02}",
        level=level,
        water=water,
        name=f"{place['town']} · " + data["sites"][old]["name"],
        samples=[
            dict(time=d["time"], level=round(level * (0.55 + 0.09 * j), 1), water=round(water * j / 5, 1))
            for j, d in enumerate(data["sites"][0]["samples"])
        ],
    )
    data["sites"].append(site)
    data["people"].append(
        dict(data["people"][0], **base, id=uid("RY", i + 16), name=c["contact"], phone=c["phone"])
    )
    data["contracts"].append(
        dict(
            data["contracts"][0],
            **base,
            id=uid("HT", i + 31),
            name=brands[i] + "收运处置协议",
            destination=names[47 + zone(i)],
        )
    )
    data["reagents"].append(
        dict(data["reagents"][old], **base, id=uid("SJ", i + 1), site=site["name"], usage=900 + i * 20)
    )
    for j, value in enumerate([level, water]):
        no = len(data["devices"]) + 1
        data["devices"].append(
            dict(
                data["devices"][j],
                **base,
                id=uid("SB", no),
                name=brands[i] + ["液位计", "水表"][j],
                site=site["name"],
                reading=value,
                status="在线",
            )
        )
    for j in range(4):
        no = len(data["batches"]) + 1
        day = f"2026-12-{1+i%3+j*4:02}"
        v = data["vehicles"][zone(i) + 3 * ((i + j) % 3)]
        amt = round(0.55 + ((i * 5 + j * 7) % 22) / 10, 2)
        kind = next(w["name"] for w in data["wastes"] if w["code"] == site["code"])
        slot = day + " 08:30–10:30"
        dest = names[47 + zone(i)]
        method = {"废润滑油": "资源化利用", "废包装物": "分类处置"}.get(kind, "物化处理")
        b = dict(
            data["batches"][0],
            **base,
            id=uid("PC", no),
            date=day,
            site=site["name"],
            storage=site["storage"],
            code=site["code"],
            name=kind,
            waste=kind,
            amount=amt,
            handover=amt,
            received=amt,
            disposed=amt,
            slot=slot,
            method=method,
            destination=dest,
            manifest=uid("LD", no),
            receipt=uid("HZ", no),
            driver=v["driver"],
            plate=v["plate"],
        )
        notes = [
            f"{names[i]} · {site['name']} · {amt} 吨",
            "申报资料核对通过",
            slot + " · " + dest,
            v["plate"] + " · " + v["driver"],
            f"{amt} 吨 · {v['plate']} · {b['manifest']}",
            dest + f" · {amt} 吨",
            f"{method} · {amt} 吨 · {b['receipt']}",
        ]
        b["events"] = [
            dict(e, time=day + e["time"][10:], note=n)
            for e, n in zip(data["batches"][0]["events"], notes)
        ]
        data["batches"].append(b)
for i, c in enumerate(companies[:12]):
    data["contracts"][i]["name"] = brands[i] + "收运处置协议"
    for j in [2 * i, 2 * i + 1]:
        dev = data["devices"][j]
        dev["name"] = brands[i] + dev["type"] + f" {j+1:02}"
data["companies"].sort(key=lambda c: names.index(c["name"]))
data["batches"].sort(key=lambda b: b["date"], reverse=True)
# The water ledger is independent of hazardous waste weights. Emit balanced monthly totals
# plus a deliberate shortage and several incomplete orders for workflow exercises.
docs = data["dossiers"] = []


def doc(i, kind, title, status, record_date, **fields):
    record = dict(
        id=uid("YW", len(docs) + 1),
        company=names[i],
        zone=zones[zone(i)],
        date=record_date,
        kind=kind,
        name=title,
        status=status,
        note="东莞测试样本",
        files=[],
        events=[
            dict(
                time=record_date + " 10:00:00",
                action="模拟登记",
                role="系统",
                account="system",
                note=status,
            )
        ],
        **fields,
    )
    docs.append(record)
    return record["id"]


totals = [0, 0, 0]
for i in range(47):
    k = zone(i)
    target = names[47 + k]
    typ = ["清洗废水", "检测废水", "研磨废水"][i % 3]
    doc(
        i,
        "filing",
        "企业报备",
        "通过审核",
        "2026-01-02",
        street=locations[order[i]]["town"],
        industry=industries[i % 12],
        process=["清洗", "实验检测", "研磨"][i % 3],
        permit=f"模拟批复-{i+1:03}",
        waterType=typ,
        limit=360,
    )
    agreement = doc(
        i,
        "agreement",
        "废水合同",
        "合同有效",
        "2026-01-03",
        waterType=typ,
        reference=f"DG-HT-{i+1:03}",
        destination=target,
        expiry="2027-12-31",
    )
    annual = doc(
        i,
        "annual",
        "年度转移计划",
        "通过审核",
        "2026-01-05",
        parent=agreement,
        destination=target,
        waterType=typ,
        year="2026",
        pollutants="COD、悬浮物",
        amount=240,
        limit=360,
    )
    qty = 2 + i % 5
    vehicle = data["vehicles"][k]
    common = dict(
        parent=annual,
        destination=target,
        waterType=typ,
        amount=qty,
        slot="09:00–11:00",
        precautions="模拟样本，核实标签",
    )
    fleet = dict(
        carrier=target, driver=vehicle["driver"], plate=vehicle["plate"], licence=f"DG-SIM-{k+1}"
    )
    actual = qty - 0.2 if i == 0 else qty
    date = f"2026-11-{1+i//2:02}"
    pickup = doc(
        i,
        "pickup",
        "收水联单",
        "已接收",
        date,
        **common,
        **fleet,
        day=date,
        collected=qty,
        received=actual,
        collectDay=date,
        receiveDay=date,
        collectSource="模拟流量计",
        receiveSource="模拟地磅",
        collectBy="demo04",
        receiveBy="demo05",
    )
    totals[k] += actual
    if i == 0:
        reason = f"{pickup} 收运 {qty} 吨，接收 {actual} 吨"
        data["alerts"].insert(
            0,
            dict(
                data["alerts"][0],
                id=uid("GD", 40),
                source=pickup,
                level="中风险",
                name="收水联单量差",
                type="收水联单量差",
                reason=reason,
                events=[
                    dict(
                        time=today + " 08:45:00",
                        action="生成预警",
                        role="系统",
                        account="system",
                        note=reason,
                    )
                ],
            ),
        )
    doc(
        i,
        "monthly",
        "储水与能耗",
        "已登记",
        "2026-11-30",
        period="2026-11",
        opening=1,
        generated=qty + 1,
        closing=2,
        water=qty * 9,
        power=120 + i * 4,
    )
    doc(
        i,
        "quality",
        "污染物检测",
        "已登记",
        date,
        day=date,
        reference=f"DG-QA-{i+1:03}",
        indicator="COD",
        reading=115 if i == 1 else 30 + i,
        limit=100,
        unit="mg/L",
        lab="模拟检测室",
    )
    if i < 10:
        status = ["草稿", "处理中心确认", "待转移", "转移中", "退回修改"][i % 5]
        extra = fleet.copy() if status in ("待转移", "转移中") else {}
        if status == "转移中":
            extra.update(collected=qty, collectDay=today, collectBy="demo04", collectSource="模拟流量计")
        doc(i, "pickup", "收水联单", status, today, **common, **extra, day=today)
for k, qty in enumerate(totals):
    doc(
        k + 47,
        "outlet",
        "处理排放",
        "已登记",
        "2026-11-30",
        period="2026-11",
        opening=0,
        treated=qty,
        discharged=round(qty - 6, 2),
        reuse=5,
        loss=1,
        closing=0,
        method="模拟处理",
        outfall=f"模拟排口{k+1}",
    )
for i, site in enumerate(data["sites"]):
    assert site["company"] == names[i]
    site.update({k: data["companies"][i][k] for k in ["town", "longitude", "latitude", "scenario"]})
ids = [row["id"] for rows in data.values() for row in rows]
assert len(ids) == len(set(ids))
assert all(
    b["company"] in names and (not b["destination"] or b["destination"] in names) for b in data["batches"]
)
for key, value in [("dongguan", data), ("dongguan-routes", routes)]:
    (root / (key + ".json")).write_text(
        json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
print({k: len(v) for k, v in data.items()})
