import { groupTrips, manifests, tonnes, waterTotals as summarizeWater } from '../../workspace/waterTotals'
import { cityPoint, points, shortest, isCity } from '../../logistics/domain/roadNetwork.js'
import { previewTrip } from '../../logistics/domain/tripState.js'
import { routePlan, tripPercent, sitePoint } from '../../logistics/domain/routePlan.js'

export const compact = (s = '') => s.replace(/^东莞/, '').replace(/（模拟）$/, '')
export const amount = (v) => (v == null ? '—' : Number(v.toFixed(3)).toString())
export const total = (rows, field) => rows.reduce((a, b) => a + Math.round((b[field] || 0) * 1000), 0) / 1000
export const colors = { 高风险: 'red', 中风险: 'gold', 低风险: 'blue' }
export const modes = [
  ['overview', '综合态势', 'Layers'],
  ['dispatch', '收运路线', 'Route'],
  ['risk', '风险预警', 'ShieldAlert'],
  ['forecast', '点位负荷', 'Gauge'],
  ['water', '废水转移', 'Droplets'],
  ['device', '设备监测', 'Activity'],
]
const priority = { 高风险: 0, 中风险: 1, 低风险: 2 }
const located = (name) => cityPoint(name) != null
// Center the 780 × 265.2 park map in the screen's 1000 × 740 coordinate system.
const localPoint = (n) => [(points[n][0] * 1000) / 780, 200 + ((points[n][1] - 82) * 1000) / 780]
const pathOf = (plan) => plan.nodes.map(isCity(plan) ? (n) => points[n] : localPoint)
const cityData = (data) => data.companies.some((c) => c.scenario === 'dongguan' || located(c.name))
function position(c, center, site, city) {
  if (located(c.name)) return points[cityPoint(c.name)]
  if (city) return null
  const node = center
    ? c.zone === '西部园区'
      ? 0
      : c.zone === '北部园区'
        ? 15
        : 17
    : sitePoint({ company: c.name, zone: c.zone, site: site?.name || '' })
  return localPoint(node)
}
const active = (b) => b.status === '已派车' || b.status === '在途'
const mismatch = (d) =>
  d.collected != null && d.amount != null &&
  Math.round(d.collected * 1000) !== Math.round(d.amount * 1000)
const includes = (c, r) => c.name === r.company || c.name === r.destination

// Prefer the origin of a matched task over its receiving center.
export function searchRows(rows, query) {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  const results = rows.filter((r) => r.search.includes(q))
  const hit = (r) => {
    if (r.id.toLowerCase() === q || r.name.toLowerCase().includes(q)) return 5
    if (r.trips.some((t) => t.plate.toLowerCase() === q)) return r.center ? 3 : 4
    if (r.transferring.some((t) => t.plate?.toLowerCase() === q)) return r.center ? 1 : 2
    return r.center ? 0 : 1
  }
  return results.sort((a, b) => hit(b) - hit(a))
}

export function buildModel(snapshot, zone) {
  const { data, forecast, today } = snapshot
  const { companies, sites, alerts, devices, batches, dossiers, vehicles, contracts, people, reagents } = data
  const city = cityData(data)
  const inZone = (r) => !zone || r.zone === zone
  const issues = alerts
    .filter((a) => a.status !== '已办结' && inZone(a))
    .sort((a, b) => priority[a.level] - priority[b.level])
  const queue = batches.filter((b) => inZone(b) && b.status === '待派车')
  const running = batches.filter((b) => inZone(b) && active(b))
  const trucks = [...new Set(running.filter((b) => b.plate).map((b) => b.plate))]
    .map((plate) => {
      const records = running.filter((b) => b.plate === plate)
      const batch = records.find((b) => b.status === '在途') || records[0]
      const vehicle = vehicles.find((v) => v.plate === plate)
      const canMap = !city || records.every((b) => located(b.company) && located(b.destination))
      const plan = canMap ? routePlan(batch, snapshot) : null
      return {
        ...batch,
        records,
        vehicle,
        plan,
        load: records.reduce((n, r) => n + (r.handover ?? r.amount), 0),
        path: plan ? pathOf(plan) : [],
        percent: tripPercent(batch),
      }
    })
    .sort((a, b) => b.percent - a.percent)
  const pickups = dossiers.filter((r) => r.kind === 'pickup' && inZone(r))
  // A dispatched pickup and an in-transit ticket have already passed center acceptance.
  const awaitingAcceptance = pickups
    .filter((t) => t.status === '处理中心确认' && t.taskRole === '处置员')
    .sort((a, b) => (a.submittedAt || a.date || '').localeCompare(b.submittedAt || b.date || '') || a.id.localeCompare(b.id))
  const waiting = pickups.filter((r) => r.status === '转移中' && r.received == null)
  const gaps = pickups.filter(mismatch)
  const tickets = [...new Set([...waiting, ...gaps, ...pickups])]
  const rows = companies.filter(inZone).map((c) => {
    const own = (r) => r.company === c.name
    const related = (r) => includes(c, r)
    const labs = sites.filter(own)
    const batch = batches.filter(related)
    const docs = dossiers.filter(related)
    const alarms = issues.filter(own)
    const estimates = forecast.rows.filter(own)
    const hardware = devices.filter(own)
    const level = labs.length ? Math.max(...labs.map((s) => s.level)) : null
    const pending = queue.filter(related)
    const trips = trucks.filter((t) => t.records.some(related))
    const water = docs.filter((d) => d.kind === 'pickup')
    const transferring = water.filter((t) => t.status === '转移中')
    const diff = water.filter(mismatch)
    const center = c.type === '处置单位'
    const week = estimates.some((r) => r.week != null) ? total(estimates, 'week') : null
    const staff = people.filter(own),
      agreements = contracts.filter(related)
    const offline = hardware.filter((d) => d.status !== '在线')
    const search = [
      c.id,
      c.name,
      c.zone,
      c.town,
      c.industry,
      c.address,
      ...batch.flatMap((b) => [b.id, b.plate, b.manifest, b.receipt, b.waste, b.driver]),
      ...docs.flatMap((w) => [w.id, w.tripNo, w.receipt, w.manifestNo, w.reference, w.plate, w.waterType]),
      ...[...labs, ...hardware, ...alarms, ...agreements].flatMap((x) => [x.name, x.id]),
    ]
      .join(' ')
      .toLowerCase()
    return {
      ...c,
      center,
      labs,
      level,
      batch,
      docs,
      hardware,
      offline,
      alarms,
      trips,
      pending,
      water,
      transferring,
      diff,
      estimates,
      week,
      agreements,
      staff,
      reagents: reagents.filter(own),
      search,
      xy: position(c, center, labs[0], city),
    }
  })
  if (!city) {
    const occupied = new Map()
    for (const row of rows) {
      const key = row.xy.join(',')
      const index = occupied.get(key) || 0
      occupied.set(key, index + 1)
      // Separate markers sharing a road node without changing the route or its cost.
      if (index) row.xy = [row.xy[0] + (index % 2 ? 1 : -1) * Math.ceil(index / 2) * 36, row.xy[1]]
    }
  }
  const fleet = vehicles.filter(
    (v) =>
      !zone ||
      trucks.some((t) => t.plate === v.plate) ||
      (inZone(v) && !batches.some((b) => active(b) && b.plate === v.plate)),
  )
  const hardware = devices.filter(inZone)
  const byName = new Map(rows.map((r) => [r.name, r]))
  return {
    rows,
    byName,
    city,
    zone,
    issues,
    trucks,
    queue,
    running,
    fleet,
    tickets,
    awaitingAcceptance,
    waiting,
    gaps,
    hardware,
    today,
    version: snapshot.version,
    zones: [
      ...new Set([...companies, ...batches, ...forecast.rows].map((r) => r.zone).filter(Boolean)),
    ].sort(),
    months: [
      ...new Set([
        today.slice(0, 7),
        ...pickups.flatMap((t) =>
          [t.collectDay, t.receiveDay, t.day].filter(Boolean).map((d) => d.slice(0, 7)),
        ),
      ]),
    ]
      .sort()
      .reverse(),
  }
}

export function waterTotals(tickets, month) {
  const { stops, received } = summarizeWater(tickets, month)
  return {
    inflow: tonnes(stops, 'collected'),
    received: tonnes(received, 'received'),
    waiting: stops.filter((t) => t.received == null),
    gaps: stops.filter(mismatch),
    matched: stops.filter((t) => t.amount != null && !mismatch(t)),
  }
}

export function recordedTrip(snapshot, id) {
  if (!id) return null
  const b = snapshot.data.batches.find((r) => r.id === id)
  if (
    !b ||
    !['已签收', '已处置'].includes(b.status) ||
    (cityData(snapshot.data) && (!located(b.company) || !located(b.destination)))
  )
    return null
  const plan = routePlan(b, snapshot, [])
  return {
    ...b,
    records: [b],
    vehicle: snapshot.data.vehicles.find((v) => v.plate === b.plate),
    plan,
    load: b.handover ?? b.amount,
    kind: 'history',
    path: pathOf(plan),
    percent: 0,
  }
}

export function waterRoute(t) {
  return waterLeg(t, t.destination)
}

function waterLeg(t, target) {
  if (!located(t.company) || !located(target) || cityPoint(t.company) === cityPoint(target)) return null
  const leg = shortest(cityPoint(t.company), cityPoint(target), 'km')
  return { ...t, target, km: leg.km, mins: leg.mins, path: leg.via.map((i) => points[i]), kind: 'water' }
}

// Follow the assigned sequence. Selecting one stop should not create a fictitious direct trip.
export function dispatchPaths(tickets, selected) {
  const ids = new Set(selected.filter(t => t.plate && t.status !== '已接收').map(t => t.id))
  return groupTrips(tickets.filter(t => t.plate && ['待转移','转移中'].includes(t.status)))
    .flatMap(({stops}) => stops.map((t,i) => {
      if (!ids.has(t.id)) return null
      const next = stops[i + 1]
      if (next && Number(next.stopIndex) !== Number(t.stopIndex) + 1) return null
      return waterLeg(t, next?.company || t.destination)
    })).filter(Boolean)
}

// Keep map counts, point labels and highlighted paths on the same filtered set as the list.
export function waterMap(model, selected) {
  const tickets = manifests(selected)
  const rows = model.rows.map(point => {
    const water = tickets.filter(t => includes(point,t))
    return { ...point, water, transferring: water.filter(t => t.status==='转移中'), diff: water.filter(mismatch) }
  })
  return { ...model, waterOnly:true, rows, byName:new Map(rows.map(r=>[r.name,r])) }
}

export const routeColor = (i) => ['#ffc162', '#59ead0', '#acb7ff', '#73c9ff', '#ff9985'][i % 5]

export function batchRoutes(row, snapshot, verified) {
  if (!row || !['待派车', '已派车'].includes(row.status)) return null
  const { available, trip, options } = previewTrip(row, snapshot, verified)
  const metric = trip.metric || row.routeMetric || 'km'
  const other = metric === 'km' ? 'mins' : 'km'
  const alternative = routePlan(row, snapshot, available?.busy, other)
  const mapRoute = (plan) =>
    !cityData(snapshot.data) || (located(row.destination) && plan.stops.every((b) => located(b.company)))
      ? { ...row, kind: 'draft', path: pathOf(plan), km: plan.km, mins: plan.mins }
      : null
  return {
    options,
    available,
    [metric]: { ...trip, route: mapRoute(trip) },
    [other]: { ...alternative, route: mapRoute(alternative) },
    samePath: trip.nodes.join(',') === alternative.nodes.join(','),
  }
}

export function asRoute(group, model) {
  const stop = group.order
    .map((id) => [...model.queue, ...model.running].find((b) => b.id === id))
    .filter(Boolean)
  return {
    ...group,
    id: group.plate,
    records: stop,
    company: stop[0]?.company,
    destination: stop[0]?.destination,
    path: pathOf(group),
    kind: 'draft',
  }
}

export function interpolate(path, fraction) {
  const distances = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1]))
  let left = distances.reduce((a, b) => a + b, 0) * fraction
  for (const [i, length] of distances.entries()) {
    if (left <= length) return path[i].map((v, j) => v + ((path[i + 1][j] - v) * left) / (length || 1))
    left -= length
  }
  return path.at(-1)
}
