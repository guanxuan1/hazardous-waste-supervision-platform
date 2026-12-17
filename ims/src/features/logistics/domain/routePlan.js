import { shortest } from './roadNetwork.js'
import { signature, activeLoads } from './vehiclePlans.js'

const hash = (s) => Array.from(s || '').reduce((i, l) => (i * 31 + l.codePointAt(0)) % 99991, 0)
export function sitePoint(b) {
  const pool =
    b.zone === '东部园区' ? [4, 5, 6, 20] : b.zone === '北部园区' ? [11, 14, 13, 12] : [9, 1, 22, 2]
  return pool[hash(b.company + b.site) % pool.length]
}

// The dashboard, route preview and assignment notes all use the last selected metric.
export let mode = 'km'
export const modes = { km: '里程最短', mins: '用时最短' }

export function setRouteMode(metric) {
  mode = metric
}

export function routePlan(r, c, partners, metric = mode) {
  const dest = c.data.companies.find((o) => o.name === r.destination)
  const final = dest?.zone === '西部园区' ? 0 : dest?.zone === '北部园区' ? 15 : 17
  const sameCar =
    partners ??
    (r.plate && ['已派车', '在途'].includes(r.status)
      ? activeLoads(c.data.batches, r.plate, r.id).filter((b) => signature(r) === signature(b))
      : [])
  // Plan backwards from the destination; choose the nearest unvisited stop.
  const left = [r, ...sameCar],
    nodes = [final],
    order = [r.destination],
    stops = []
  let km = 0,
    mins = 0
  while (left.length) {
    const best = left
      .map((b, i) => ({ ...shortest(sitePoint(b), nodes[0], metric), i }))
      .sort((a, b) => a[metric] - b[metric])[0]
    const [stop] = left.splice(best.i, 1)
    order.unshift(stop.company)
    stops.unshift(stop)
    nodes.unshift(...best.via.slice(0, -1))
    km += best.km
    mins += best.mins
  }
  const summary = `${modes[metric]} · ${km.toFixed(1)} 公里 · ${Math.ceil(mins)} 分钟 · ${order.join(' → ')}`
  return { km, mins: Math.ceil(mins), nodes, order, stops, summary }
}

export function tripPercent(r) {
  return r.status === '在途' ? 25 + (hash(r.id) % 50) : ['已签收', '已处置'].includes(r.status) ? 100 : 0
}
