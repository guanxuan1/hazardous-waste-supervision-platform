import { shortest, cityPoint } from './roadNetwork.js'
import { signature, activeLoads } from './vehiclePlans.js'

const hash = (s) => Array.from(s || '').reduce((i, l) => (i * 31 + l.codePointAt(0)) % 99991, 0)
export function sitePoint(b) {
  const pool =
    b.zone === '东部园区' ? [4, 5, 6, 20] : b.zone === '北部园区' ? [11, 14, 13, 12] : [9, 1, 22, 2]
  return cityPoint(b.company) ?? pool[hash(b.company + b.site) % pool.length]
}

export const modes = { km: '里程最短', mins: '用时最短' }

export function routePlan(r, c, partners, metric = r.routeMetric === 'mins' ? 'mins' : 'km') {
  const dest = c.data.companies.find((o) => o.name === r.destination)
  const local = cityPoint(r.company)
  const target = cityPoint(r.destination)
  const final =
    local != null ? (target ?? local) : dest?.zone === '西部园区' ? 0 : dest?.zone === '北部园区' ? 15 : 17
  const sameCar =
    partners ??
    (r.plate && ['已派车', '在途'].includes(r.status)
      ? activeLoads(c.data.batches, r.plate, r.id).filter((b) => signature(r) === signature(b))
      : [])
  const saved = r.plannedRoute || r.dispatchDecision
  if (
    saved &&
    saved.metric === metric &&
    saved.trip.plate === r.plate &&
    (['已签收', '已处置'].includes(r.status) ||
      (r.tripId && saved.trip.order.every((id) => c.data.batches.some((b) => b.id === id && b.tripId === r.tripId))) ||
      (saved.trip.order.length === sameCar.length + 1 &&
        sameCar.every((b) => saved.trip.order.includes(b.id))))
  ) {
    const stops = saved.trip.order.map((id) => c.data.batches.find((b) => b.id === id))
    const order = [...stops.map((b) => b.company), r.destination]
    return {
      ...saved.trip,
      stops,
      order,
      mins: saved.trip.mins - saved.trip.service,
      summary: modes[metric] + ' · ' + order.join(' → '),
    }
  }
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
