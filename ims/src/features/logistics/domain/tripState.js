import { stageRows, stages } from './stages.js'
import { vehiclePlans } from './vehiclePlans.js'
import { routePlan } from './routePlan.js'

const phases = {
  待派车: ['待派车', '预演'],
  已派车: ['待收运', '预演'],
  在途: ['在途', '实时'],
  已签收: ['已签收', '回放'],
  已处置: ['已签收', '回放'],
}
export const phaseOptions = ['待派车', '待收运', '在途', '已签收', '异常']

export function initialTripId(c) {
  if (c.pageId) return c.pageId
  const current = c.transitOnly ? c.data.batches.find((b) => b.status === '在途') : null
  return current?.id || stageRows(c.data.batches, stages.slice(1))[0]?.id || ''
}

// An open alert coexists with the transport phase, even on a historical receipt.
export function trips(c, initial = initialTripId(c)) {
  const open = new Map()
  for (const alert of c.data.alerts) {
    if (!alert.batch || alert.status === '已办结') continue
    if (!open.has(alert.batch)) open.set(alert.batch, [])
    open.get(alert.batch).push(alert)
  }
  return stageRows(c.data.batches, stages.slice(1), initial).map((r) => {
    const [phase, playback] = phases[r.status]
    const alerts = open.get(r.id) || []
    const offline =
      r.status === '已派车' || r.status === '在途'
        ? c.data.vehicles.find((v) => v.plate === r.plate)?.status !== '在线'
        : false
    const reassigned = r.status === '已派车' && r.events.some((e) => e.action === '改派')
    return { ...r, phase, playback, alerts, offline, reassigned, exception: !!(alerts.length || offline) }
  })
}

export function previewTrip(r, c) {
  const options = r.status === '待派车' ? vehiclePlans(r, c) : []
  const available = options.find((o) => !o.problems.length)
  const vehicle = available?.v || c.data.vehicles.find((v) => v.plate === r.plate)
  const trip = routePlan(r, c, available?.busy)
  return { options, available, vehicle, trip }
}
