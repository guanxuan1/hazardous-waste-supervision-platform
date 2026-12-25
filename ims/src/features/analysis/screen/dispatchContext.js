import { trips } from '../../logistics/domain/tripState'
import { driverNext } from '../../logistics/actions/driver'
import { amount, total } from './screenData'

export const board = '任务看板'
export const gallery = '路线图册'
export const bookings = '收运预约'
export const scales = '现场计量与交接'
export const feedback = '司机任务反馈'
export const taskAreas = {
  tasks: board,
  booking: bookings,
  driver: feedback,
  handover: scales,
  routes: gallery,
}
export function viewForArea(area) {
  return Object.keys(taskAreas).find((key) => taskAreas[key] === area) || 'tasks'
}
export const allSigned = '全部已签收'
export const driverSteps = ['接单', '到达', '待前站离开', '现场交接', '离开', '待同车取运完成', '待签收']
export const activeTask = (r) => ['已派车', '在途'].includes(r.status)
export const signed = (r) => ['已签收', '已处置'].includes(r.status)

export function taskRows(snapshot, zone) {
  return [...trips(snapshot, ''), ...snapshot.data.batches.filter((r) => r.status === '已批准')].filter(
    (b) => !zone || b.zone === zone,
  )
}
export function inArea(r, area) {
  if (area === bookings) return ['已批准', '待派车', '已派车'].includes(r.status)
  if (area === scales) return activeTask(r) || signed(r)
  if (area === feedback) return activeTask(r)
  return r.status !== '已批准'
}
export function matchesStage(r, stage) {
  if (!stage) return true
  if (stage === '异常') return r.exception
  if (stage === allSigned) return signed(r)
  if (driverSteps.includes(stage)) return activeTask(r) && driverNext(r) === stage
  return r.status === stage
}

export function screenEntry(snapshot, current, params) {
  const view = params.get('view')
  const id = params.get('id')
  const metric = params.get('metric') || ''
  const batch = snapshot.data.batches.find((b) => b.id === id)
  const site = snapshot.forecast.rows.find((r) => r.siteId === id)
  const forecast = view === 'weekly' || view === 'forecast'
  const plan = view === 'campus' || id === 'optimize'
  const transit = id === 'in-transit' || (view === 'tracking' && !id)
  const defaults = { 企业经办人: bookings, 驾驶员: feedback, 处置员: scales }
  const targets = { ...taskAreas, tracking: gallery }
  // The main navigation opens the shared cockpit. Preserve role queues for focused deep links.
  const area = !view && !id && !metric ? board :
    (Object.hasOwn(targets, view) && targets[view]) ||
    (transit || (batch && !forecast && !plan) ? gallery : defaults[current.role] || board)
  const stage = transit
    ? '在途'
    : {
        待预约: '已批准',
        待收运: '已派车',
        待交接: area === feedback ? '现场交接' : '已派车',
        待接单: '接单',
        待到达: '到达',
        待离开: '离开',
      }[metric] || metric
  const selection = forecast
    ? { work: 'forecast', siteId: site?.siteId, name: site?.company, weekly: view === 'weekly', metric }
    : batch && !plan
      ? {
          work: 'batch',
          id: batch.id,
          name: snapshot.data.companies.some((r) => r.name === batch.company)
            ? batch.company
            : batch.destination,
          plate: batch.plate,
          tab: '批次',
        }
      : null
  return {
    boardOpen: id === 'vehicles' || view === 'tasks' || (area === board && !!stage),
    view: plan ? 'campus' : forecast ? view : viewForArea(area),
    area,
    stage:
      !forecast &&
      ['已批准', '待派车', '已派车', '在途', '已签收', '已处置', '异常', allSigned, ...driverSteps].includes(
        stage,
      )
        ? stage
        : '',
    selection,
    mode: forecast
      ? 'forecast'
      : plan || batch?.status === '待派车' || (!batch && area === gallery)
        ? 'dispatch'
        : 'overview',
    fleet:
      plan || batch?.status === '待派车'
        ? '待派车'
        : id === 'vehicles'
          ? '车队'
          : area === bookings || batch?.status === '已批准'
            ? '待预约'
            : '执行中',
    ids: plan && batch ? [batch.id] : null,
    indicators: !!defaults[current.role] || current.role === '调度员' || !!view,
    missing: !!id && !batch && !site && !['optimize', 'vehicles', 'in-transit'].includes(id),
  }
}

export function workload(rows, role, area) {
  const driver = area === feedback
  const defs = driver
    ? [
        ['ClipboardCheck', '待接单', '接单'],
        ['MapPin', '待到达', '到达'],
        ['Scale', '待交接', '现场交接'],
        ['Truck', '待离开', '离开'],
        ['PackageCheck', '待签收', '待签收'],
        ['TriangleAlert', '异常任务', '异常'],
      ]
    : [
        ['CalendarDays', '待预约', '已批准', bookings],
        ['Route', '待派车', '待派车', gallery],
        ['Truck', '已派车', '已派车', scales],
        ['Navigation', role === '处置员' ? '待签收' : '在途', role === '处置员' ? '待签收' : '在途', scales],
        ['PackageCheck', '全部已签收', allSigned, scales],
        ['TriangleAlert', '异常任务', '异常', gallery],
      ]
  return defs.map(([icon, label, stage, area = feedback], i) => {
    const items = rows.filter((r) => inArea(r, area) && matchesStage(r, stage))
    const note =
      stage === allSigned
        ? items.filter((r) => r.status === '已签收').length +
          ' 待处置 · ' +
          items.filter((r) => r.status === '已处置').length +
          ' 已处置'
        : amount(
            total(
              items.map((r) => ({ load: r.handover ?? r.amount })),
              'load',
            ),
          ) + ' 吨'
    return [
      icon,
      label,
      items.length,
      '批',
      stage,
      ['aqua', 'gold', 'violet', 'blue', 'cyan', 'red'][i],
      note,
      area,
    ]
  })
}
