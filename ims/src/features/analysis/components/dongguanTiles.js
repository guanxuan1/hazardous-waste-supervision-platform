// Same 1000 × 740 projection as the route graph. Decode each local vector tile once.
const cache = new Map()
function prepare([kind, name, xy]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  const path = xy.length > 2 ? new Path2D() : null
  for (let i = 0; i < xy.length; i += 2) {
    const x = xy[i] / 100,
      y = xy[i + 1] / 100
    x0 = Math.min(x, x0)
    x1 = Math.max(x, x1)
    y0 = Math.min(y, y0)
    y1 = Math.max(y, y1)
    if (path) path.lineTo(x, y)
  }
  return { kind, name, xy, path, x0, x1, y0, y1 }
}
export function readTile(key) {
  if (!cache.has(key)) {
    const url = '/assets/dongguan/' + key + '.js'
    const task = import(/* @vite-ignore */ url).then(({ default: items }) =>
      key === 'city' || key === 'streets'
        ? items.map(prepare)
        : items.map(([id, value]) => ({ ...prepare(value), id })),
    )
    cache.set(key, task)
  }
  return cache.get(key)
}
export function tileKeys({ zoom, style, width }, w, h) {
  const keys = ['city']
  if (zoom >= 2) keys.push('streets')
  if (zoom >= 4) {
    const tile = width / 8
    for (let x = Math.max(0, Math.floor(-style.left / tile)); x < 8 && x * tile < w - style.left; x++) {
      for (let y = Math.max(0, Math.floor(-style.top / tile)); y < 6 && y * tile < h - style.top; y++)
        keys.push(x + '-' + y)
    }
  }
  return keys.join(',')
}

const land = ['city', 'block', 'green', 'water', 'building']
const roads = ['path', 'service', 'street', 'link', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway']
const weights = [0.8, 1.3, 1.8, 1.6, 2.2, 2.6, 3, 3.5, 3.7]
const night = {
  back: '#091e2c',
  city: '#102f40',
  block: '#18394d',
  green: '#11463e',
  water: '#10567b',
  river: '#2075a1',
  building: '#2b4e60',
  district: '#52778a',
  edge: '#50c5ca',
  rail: '#7996af',
  casing: '#0d2739',
  halo: '#0d2434',
  roads: ['#385565', '#416679', '#497083', '#5b8294', '#648799', '#7392a2', '#90adba', '#c5ab7c', '#e7b672'],
  ink: '#e0ecf2',
  town: '#ffffff',
  village: '#d6edf4',
  park: '#79edbe',
  station: '#78d3ff',
  medical: '#ffa9ae',
  school: '#a5c8ff',
  estate: '#b7cfdb',
  bus: '#72cde6',
  public: '#d3bdfd',
  poi: '#c4d9e9',
  riverText: '#7ed4ff',
  major: '#ffdf9c',
}
const day = {
  back: '#e5eced',
  city: '#f3f3ed',
  block: '#e3e6ec',
  green: '#c5e6ca',
  water: '#9ad6eb',
  river: '#7ebede',
  building: '#cdd5dc',
  district: '#90a4b4',
  edge: '#548c9d',
  rail: '#94a3b1',
  casing: '#cbd4d6',
  halo: '#fbfffe',
  roads: ['#c4c6bb', '#fafafa', '#fff', '#fff7dc', '#fff', '#fff', '#ffffeb', '#ffe1a1', '#ffc878'],
  ink: '#384e5a',
  town: '#142f47',
  village: '#27475d',
  park: '#0a7959',
  station: '#006daa',
  medical: '#b64653',
  school: '#385387',
  estate: '#425360',
  bus: '#16678e',
  public: '#6b538b',
  poi: '#455669',
  riverText: '#1774a1',
  major: '#805421',
}
// Minimum zoom, collision priority, font size and symbol type.
const labels = {
  town: [1, 0, 16],
  motorway: [1, 1, 12],
  trunk: [1, 2, 12],
  station: [1.2, 3, 13],
  primary: [1.4, 4, 12],
  village: [1.45, 5, 14],
  park: [1.6, 6, 13],
  secondary: [2, 7, 12],
  medical: [2.2, 8, 12],
  river: [2.2, 9, 12],
  tertiary: [2.5, 10, 12],
  school: [2.7, 11, 12],
  public: [3, 12, 12],
  estate: [3.3, 13, 12],
  street: [4, 14, 12],
  rail: [5, 15, 11],
  poi: [6, 16, 12],
  bus: [7, 17, 11],
  service: [8, 18, 11],
  path: [12, 19, 11],
}

function roadLabel(feature, scale, left, top, w, h, minLength) {
  const { xy } = feature
  // Clip each segment against the viewport. Place the text midway along
  // the longest visible run, including roads with no vertex on screen.
  let longest = 0,
    best = [],
    length = 0,
    run = []
  for (let i = 2; i < xy.length; i += 2) {
    const x = left + (xy[i - 2] * scale) / 100,
      y = top + (xy[i - 1] * scale) / 100
    const dx = ((xy[i] - xy[i - 2]) * scale) / 100,
      dy = ((xy[i + 1] - xy[i - 1]) * scale) / 100
    let a = 0,
      b = 1
    if (dx) {
      a = Math.max(a, ((dx > 0 ? 0 : w) - x) / dx)
      b = Math.min(b, ((dx > 0 ? w : 0) - x) / dx)
    } else if (x < 0 || x > w) b = 0
    if (dy) {
      a = Math.max(a, ((dy > 0 ? 0 : h) - y) / dy)
      b = Math.min(b, ((dy > 0 ? h : 0) - y) / dy)
    } else if (y < 0 || y > h) b = 0
    if (b > a) {
      const len = Math.hypot(dx, dy) * (b - a)
      run.push([x + a * dx, y + a * dy, dx * (b - a), dy * (b - a), len])
      length += len
      if (length > longest) {
        longest = length
        best = run
      }
    }
    if (b < 1 || b <= a) {
      run = []
      length = 0
    }
  }
  if (longest < minLength) return null
  let d = longest / 2
  for (const [x, y, dx, dy, len] of best) {
    if (d <= len) return [x + (dx * d) / len, y + (dy * d) / len, Math.atan(dy / (dx || 0.0001))]
    d -= len
  }
}

function drawLabels(ctx, features, p, view, w, h, blockers, dark, boundary) {
  const {
    zoom,
    style: { left, top },
  } = view
  const scale = view.width / 1000
  const factor = Math.max(1.06, Math.min(1.65, view.width / zoom / 1170))
  const occupied = dark
    ? [
        [0, 0, 102, 44],
        [w - 50, 0, w, 55],
        [w - 52, h - 180, w, h],
        [0, h - 108, 110, h],
      ]
    : [
        [0, 0, 55, 122],
        [0, h - 94, 108, h],
      ]
  for (const [x, y] of blockers) {
    const px = x * scale + left,
      py = y * scale + top
    occupied.push([px - 14, py - 14, px + 14, py + 14])
    if (zoom >= 2.5) occupied.push([px - 50, py + 10, px + 50, py + 30])
  }
  const placed = new Set()
  const count = { roads: 0, places: 0 }
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3.4 * factor
  ctx.strokeStyle = p.halo
  features.sort((a, b) => labels[a.kind][1] - labels[b.kind][1])
  for (const f of features) {
    const { name, kind, path } = f
    if (placed.has(name)) continue
    const font = labels[kind][2] * factor
    const dot = !path && kind !== 'town' && kind !== 'village'
    const length = name.length * font + (dot ? 12 : 0)
    const point = path
      ? roadLabel(f, scale, left, top, w, h, length * 1.22)
      : [f.x0 * scale + left, f.y0 * scale + top, 0]
    if (!point) continue
    // Leave the road center free for blue and turquoise route overlays.
    if (path) {
      point[0] += Math.sin(point[2]) * 10 * factor
      point[1] -= Math.cos(point[2]) * 10 * factor
    }
    const [x, y, angle] = point
    if (
      path &&
      !ctx.isPointInPath(
        boundary,
        ((x - left) / scale) * ctx.getTransform().a,
        ((y - top) / scale) * ctx.getTransform().a,
      )
    )
      continue
    const sine = Math.abs(Math.sin(angle)),
      cosine = Math.abs(Math.cos(angle))
    const rw = (length * cosine) / 2 + (font * sine) / 2 + 9,
      rh = (length * sine) / 2 + (font * cosine) / 2 + 7
    const a = dot ? x - 8 : x - rw,
      b = y - rh,
      c = dot ? x + length + 5 : x + rw,
      d = y + rh
    if (
      a < 3 ||
      b < 3 ||
      c > w - 3 ||
      d > h - (dark ? 40 : 12) ||
      occupied.some(([x0, y0, x1, y1]) => a < x1 && c > x0 && b < y1 && d > y0)
    )
      continue
    placed.add(name)
    occupied.push([a, b, c, d])
    ctx.save()
    ctx.translate(x, y)
    if (angle) ctx.rotate(angle)
    ctx.font = (kind === 'town' ? '700 ' : '500 ') + font + 'px "Microsoft YaHei",sans-serif'
    ctx.fillStyle = path
      ? kind === 'river'
        ? p.riverText
        : kind === 'motorway' || kind === 'trunk'
          ? p.major
          : p.ink
      : p[kind]
    if (dot) {
      ctx.beginPath()
      ctx.arc(0, 0, 3 * factor, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.fill()
      ctx.textAlign = 'left'
    }
    ctx.strokeText(name, dot ? 7 * factor : 0, 0)
    ctx.fillText(name, dot ? 7 * factor : 0, 0)
    ctx.restore()
    if (path) count.roads++
    else count.places++
  }
  return count
}

export function paintMap(canvas, tiles, view, w, h, blockers, dark) {
  const ctx = canvas.getContext('2d')
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr)
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr)
  const {
      zoom,
      style: { left, top },
    } = view,
    scale = view.width / 1000
  const p = dark ? night : day
  const paths = {},
    seen = new Set(),
    text = []
  const l = (-left - 5) / scale,
    r = (w - left + 5) / scale,
    t = (-top - 5) / scale,
    b = (h - top + 5) / scale
  for (const tile of tiles)
    for (const feature of tile) {
      const { x0, x1, y0, y1, path, kind, name, id } = feature
      if (kind !== 'city' && (x0 > r || x1 < l || y0 > b || y1 < t)) continue
      if (id && seen.has(id)) continue
      if (id) seen.add(id)
      if (path) {
        paths[kind] ??= new Path2D()
        paths[kind].addPath(path)
      }
      if (name && zoom >= labels[kind]?.[0]) text.push(feature)
    }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = p.back
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.transform(scale, 0, 0, scale, left, top)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const stroke = (key, color, size) => {
    if (!paths[key]) return
    ctx.strokeStyle = color
    ctx.lineWidth = size / scale
    ctx.stroke(paths[key])
  }
  ctx.save()
  ctx.clip(paths.city)
  for (const k of land)
    if (paths[k] && (k !== 'building' || zoom >= 5)) {
      ctx.fillStyle = p[k]
      ctx.fill(paths[k])
      if (k === 'building' && zoom >= 12) stroke(k, p.casing, 0.65)
    }
  stroke('river', p.river, Math.min(6, 0.85 + scale * 0.2))
  ctx.setLineDash([5 / scale, 5 / scale])
  stroke('district', p.district, 1)
  stroke('rail', p.rail, 1.3)
  ctx.setLineDash([])
  const size = Math.min(3.6, Math.max(0.48, Math.sqrt(scale / 5)))
  roads.forEach((k, i) => {
    if ((k === 'path' && zoom < 6) || (k === 'tertiary' && zoom < 1.7)) return
    const width = size * weights[i]
    if (width > 1.2) stroke(k, p.casing, width + 1.5)
    stroke(k, p.roads[i], width)
  })
  ctx.restore()
  stroke('city', p.edge, 1.8)
  ctx.restore()
  const count = drawLabels(ctx, text, p, view, w, h, blockers, dark, paths.city)
  canvas.dataset.roads = count.roads
  canvas.dataset.places = count.places
  canvas.dataset.zoom = zoom.toFixed(2)
}
