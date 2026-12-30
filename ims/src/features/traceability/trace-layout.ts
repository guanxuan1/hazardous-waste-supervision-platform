import type { Branch } from './trace-stages'

export type Point = { x: number; y: number }
export type Camera = Point & { k: number }
export const origin: Camera = { x: 0, y: 0, k: 1 }
export function magnify(view: Camera, factor: number, anchor: Point): Camera {
  const k = Math.min(8, Math.max(1, view.k * factor))
  if (k === 1) return origin
  return {
    k,
    x: anchor.x - ((anchor.x - view.x) * k) / view.k,
    y: anchor.y - ((anchor.y - view.y) * k) / view.k,
  }
}

const kinds = ['清洗废水', '检测废水', '研磨废水']
const legacy = ['实验室废液', '废有机溶剂', '废润滑油', '废包装物']
const colors = ['#52edcf', '#ffffff', '#ffda93', '#f39b98', '#5af6bd', '#7ca8ff']
export type Cluster = Point & { name: string; color: string; count: number; rx: number; ry: number }
export type Star = Point & { branch: Branch; group: Cluster; size: number; seed: number }

export function randomSource(initial: number) {
  let seed = initial
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// Keep the four main waste classes in recognizable regions. Other classes share the available ellipse.
function region(i: number, n: number) {
  if (n === 1) return [640, 360, 525, 300]
  if (n === 2)
    return [
      [360, 400, 328, 279],
      [934, 297, 288, 255],
    ][i]
  if (n === 3)
    return [
      [379, 365, 342, 306],
      [918, 195, 295, 154],
      [904, 524, 279, 161],
    ][i]
  if (n === 4)
    return [
      [371, 373, 336, 307],
      [840, 181, 276, 146],
      [805, 536, 237, 157],
      [1114, 356, 120, 150],
    ][i]
  const cols = Math.ceil(Math.sqrt(n * 1.6)),
    rows = Math.ceil(n / cols)
  return [
    (((i % cols) + 0.5) * 1280) / cols,
    ((Math.floor(i / cols) + 0.5) * 720) / rows,
    600 / cols,
    330 / rows,
  ]
}

export function arrange(branches: Branch[], portrait: boolean) {
  const rand = randomSource(61031)
  const grouped = new Map<string, Branch[]>()
  for (const b of branches) {
    const name = b.order.waste || '未分类'
    if (!grouped.has(name)) grouped.set(name, [])
    grouped.get(name)!.push(b)
  }
  const stars: Star[] = []
  const groups: Cluster[] = []
  const names = [...grouped.keys()].sort((a, b) => grouped.get(b)!.length - grouped.get(a)!.length)
  names.forEach((name, i) => {
    const items = grouped.get(name)!
    const [x, y, rx, ry] = region(i, names.length)
    const kind = Math.max(kinds.indexOf(name), legacy.indexOf(name))
    const group = {
      name,
      count: items.length,
      color: colors[(kind < 0 ? i : kind) % colors.length],
      x,
      y,
      rx,
      ry,
    }
    groups.push(group)
    items.forEach((branch, j) => {
      const theta = j * 2.4 + rand() * 0.65 - 1.26
      const d = 0.23 + 0.77 * Math.sqrt((j + rand() * 0.75) / items.length)
      const size = 3.5 + Math.min(6, Math.sqrt(branch.order.amount || 0) * 1.9) + rand() * 2.7
      stars.push({
        branch,
        group,
        seed: rand(),
        size,
        x: x + Math.cos(theta) * rx * d,
        y: y + Math.sin(theta) * ry * d,
      })
    })
  })
  if (portrait) for (const p of [...groups, ...stars]) [p.x, p.y] = [p.y, 1280 - p.x]
  const w = portrait ? 720 : 1280,
    h = portrait ? 1280 : 720
  const gap = Math.min(87, 770 / Math.sqrt(stars.length))
  // Separate order labels and reserve the area around each category title.
  for (let pass = 0; pass < 32; pass++) {
    for (const [i, a] of stars.entries()) {
      for (let j = 0; j < i; j++) {
        const b = stars[j],
          dx = a.x - b.x,
          dy = (a.y - b.y) * 1.3
        if (Math.abs(dx) > gap || Math.abs(dy) > gap) continue
        const d = Math.hypot(dx, dy) || 0.01
        if (d >= gap) continue
        const f = (gap / d - 1) * 0.48
        a.x += dx * f
        a.y += dy * f
        b.x -= dx * f
        b.y -= dy * f
      }
      for (const g of groups) {
        const dx = a.x - g.x,
          dy = a.y - g.y + 12
        const limitX = portrait ? 150 : 128,
          limitY = portrait ? 82 : 69
        if (Math.abs(dx) < limitX && Math.abs(dy) < limitY) {
          if (Math.abs(dx) / limitX > Math.abs(dy) / limitY) a.x = g.x + Math.sign(dx || 1) * limitX
          else a.y = g.y - 12 + Math.sign(dy || 1) * limitY
        }
      }
      a.x = Math.max(41, Math.min(w - 46, a.x))
      a.y = Math.max(27, Math.min(h - 44, a.y))
    }
  }
  return { groups, stars, w, h }
}
export type Scene = ReturnType<typeof arrange>

// Link each order to its closest peers, including a different waste class where available.
export function relations(stars: Star[]) {
  const links: { a: Star; b: Star; source: boolean }[] = []
  const seen = new Set<string>()
  for (const [i, a] of stars.entries()) {
    const order = a.branch.order
    const matches = stars
      .map((b, j) => {
        const other = b.branch.order
        const source = Boolean(order.company && order.company === other.company)
        const receiver = order.destination && order.destination === other.destination
        if (i === j || (!source && !receiver)) return null
        return { b, j, source, d: Math.hypot(a.x - b.x, a.y - b.y) }
      })
      .filter((m) => m != null)
      .sort((l, r) => l.d - r.d)
    for (const match of [matches.find((m) => m.b.group !== a.group), ...matches.slice(0, 5)]) {
      if (!match) continue
      const { b, j, source } = match
      const key = i < j ? i + '_' + j : j + '_' + i
      if (!seen.has(key)) {
        links.push({ a, b, source })
        seen.add(key)
      }
    }
  }
  return links
}
