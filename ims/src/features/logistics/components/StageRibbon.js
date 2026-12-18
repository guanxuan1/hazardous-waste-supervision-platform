import { kpis, metricURL } from '../../../components/operations/ui.js'

const targets = {
  已批准: ['booking', 'CalendarDays'],
  待派车: ['dispatch', 'Route'],
  已派车: ['handover', 'Truck'],
  在途: ['dispatch/in-transit', 'Navigation'],
  已签收: ['stock/available', 'PackageCheck'],
  已处置: ['disposal/processed', 'BadgeCheck'],
}

export function stageRibbon(context, statuses) {
  const items = statuses.map((status) => [
    status === '已批准' ? '待预约' : status,
    context.data.batches.filter((r) => r.status === status).length,
    '批',
    targets[status][1],
  ])
  return kpis(
    items,
    statuses.map((status) => {
      const [target] = targets[status]
      if (target === context.page) return { filter: { status } }
      return target === 'handover' ? metricURL(target, status) : target
    }),
  )
}
