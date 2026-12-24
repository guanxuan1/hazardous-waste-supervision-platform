import { stageRows, stages } from './stages.js'
import { vehiclePlans } from './vehiclePlans.js'
import { routePlan } from './routePlan.js'

const playbackModes = { 待派车: '预演', 已派车: '预演', 在途: '模拟实时', 已签收: '回放', 已处置: '回放' }

// An open alert coexists with the transport phase, even on a historical receipt.
export function trips(c, initial = '') {
  const open = new Map()
  for (const alert of c.data.alerts) {
    if (!alert.batch || alert.status === '已办结') continue
    if (!open.has(alert.batch)) open.set(alert.batch, [])
    open.get(alert.batch).push(alert)
  }
  return stageRows(c.data.batches, stages.slice(1), initial).map((r) => {
    const playback = playbackModes[r.status]
    const alerts = open.get(r.id) || []
    const offline =
      r.status === '已派车' || r.status === '在途'
        ? c.data.vehicles.find((v) => v.plate === r.plate)?.status !== '在线'
        : false
    const reassigned = r.status === '已派车' && r.events.some((e) => e.action === '改派')
    return { ...r, playback, alerts, offline, reassigned, exception: !!(alerts.length || offline) }
  })
}

export function previewTrip(r, c, verified) {
  const options = r.status === '待派车' ? vehiclePlans(r, c, verified) : []
  const available = options.find((o) => !o.problems.length)
  const vehicle = available?.v || c.data.vehicles.find((v) => v.plate === r.plate)
  const plan = available?.trip
  if (plan) {
    const stops = plan.order.map((id) => c.data.batches.find((b) => b.id === id))
    const trip = { ...plan, stops, order: [...stops.map((b) => b.company), r.destination],
      mins: plan.mins - plan.service,
      summary: plan.km + ' 公里 · 行驶 ' + (plan.mins - plan.service) + ' 分钟 · 作业 ' + plan.service + ' 分钟' }
    return { options, available, vehicle, trip }
  }
  const trip = routePlan(r, c, available?.busy)
  return { options, available, vehicle, trip }
}
