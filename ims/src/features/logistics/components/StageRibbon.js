import { icon } from '../../../components/operations/ui.js'

const targets = {
  已批准: ['booking', 'CalendarDays'],
  待派车: ['dispatch', 'Route'],
  已派车: ['handover', 'Truck'],
  在途: ['dispatch/in-transit', 'Navigation'],
  已签收: ['disposal', 'PackageCheck'],
  已处置: ['receipts', 'BadgeCheck'],
}

export function stageRibbon(batches, statuses) {
  const items = statuses.map((status) => {
    const [target, glyph] = targets[status]
    const count = batches.filter((r) => r.status === status).length
    const label = status === '已批准' ? '待预约' : status
    return `<a href="#${target}"><span class="lg-phase">${icon(glyph, 21)}</span><span>${label}<b>${count} <small>批</small></b></span>${icon('ArrowUpRight', 17)}</a>`
  })
  return `<div class="lg-ribbon">${items.join('')}</div>`
}
