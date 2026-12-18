import { btn, delta, esc, icon, kv } from '../../../components/operations/ui.js'
import { attachments, exportEvidence } from '../../traceability/batch-evidence.js'
import { activeLoads, signature } from '../domain/vehiclePlans.js'
import { routePlan, tripPercent } from '../domain/routePlan.js'
import { previewTrip } from '../domain/tripState.js'
import { offerAssignment } from '../actions/assignment.js'
import { actionFor } from './BatchTable.js'
import { mapPanel } from './RouteMap.js'
import { info, tiny, tons } from './shared.js'
import { vehicleLoad } from './VehicleLoad.js'
import '../styles/vehicle-load.css'

function notice(row, c) {
  const flags = row.alerts.map(
    (alert) => `<div>${icon('Info', 16)}<span><b>${esc(alert.type)}</b> · ${esc(alert.reason)}</span>
 ${btn('查看', () => c.alert(alert), 'ghost compact')}</div>`,
  )
  if (row.offline) flags.push(`<div>${icon('Info', 16)}车辆定位离线，请核对执行车辆。</div>`)
  if (row.reassigned)
    flags.push(`<div>${icon('Truck', 16)}已改派至 ${esc(row.plate)} · ${esc(row.driver)}</div>`)
  return flags.length
    ? `<section class="dispatch-notice" aria-label="任务提醒">${flags.join('')}</section>`
    : ''
}

export function receipt(row, c) {
  const record = row.events.findLast((e) => e.action.includes('签收'))
  const files = row.files.filter((f) => /签收|回单|磅单/.test(f.name + ' ' + f.note))
  const difference = delta(row)
  const summary = kv([
    ['接收单位', row.destination],
    ['签收时间', record?.time],
    ['车牌 · 司机', row.plate + ' · ' + row.driver],
    ['电子联单', row.manifest],
    ['交接净重', tons(row.handover)],
    ['实收量', tons(row.received)],
    ['差异（交接 − 实收）', tons(difference)],
    ['签收岗位', record?.role],
    ['签收记录', record?.note],
    ['处置回执号', row.receipt],
  ])
  const open = () =>
    c.modal(
      '签收回单 · ' + row.id,
      summary +
        (attachments({ ...row, files }) || info('暂无签收附件，此处展示系统登记的签收记录。')) +
        `<div class="bar">${btn('批次详情', () => c.detail(row.id))}${btn('导出记录', () => exportEvidence(row), 'primary')}</div>`,
    )
  return {
    body: `<div class="dispatch-signed">
    <span>实收量</span><strong>${tons(row.received)}</strong>
    <div>${tiny('交接净重', tons(row.handover))}${tiny('差异（交接 − 实收）', tons(difference))}</div>
   </div>
   <div class="lg-fields">${tiny('签收时间', record?.time)}${tiny('签收凭证', files.length ? files.length + ' 份附件' : '系统签收记录')}
   ${tiny('执行车辆', row.plate)}${tiny('电子联单', row.manifest || '未关联')}</div>
   ${info(row.destination + (row.receipt ? ' · 处置回执 ' + row.receipt : ''))}`,
    open,
    action: btn('查看回单', open, 'primary'),
  }
}

function underway(row, trip) {
  const progress = tripPercent(row)
  return `<div class="dispatch-live">
  <div><span>运输进度 <b data-live-progress>${progress}%</b></span><span>剩余 <b data-live-eta>约 ${Math.ceil(trip.mins * (1 - progress / 100))} 分钟</b></span></div>
  <progress aria-label="模拟运输进度" max="100" data-live-meter value="${progress}"></progress>
 </div>`
}

function active(row, c, { available, vehicle, trip, options }) {
  const waiting = row.phase === '待派车'
  const busy = waiting ? available?.busy || [] : activeLoads(c.data.batches, row.plate, row.id)
  const matching = waiting
    ? c.data.batches.filter(
        (b) =>
          b.id !== row.id &&
          b.status === '待派车' &&
          signature(b) === signature(row) &&
          options.some((o) => !o.problems.length && o.remain >= +(row.amount + b.amount).toFixed(3)),
      )
    : []
  const linkTask = (b) =>
    `<a class="dispatch-companion" href="#dispatch/${encodeURIComponent(b.id)}">${esc(b.id)}</a>`
  const companions = busy.length ? busy.map(linkTask).join('、') : ''
  const hint = waiting
    ? [
        companions && '可拼车 ' + companions,
        matching.length && '可一同调度 ' + matching.map(linkTask).join('、'),
      ]
        .filter(Boolean)
        .join(' / ') || (available ? '本次无可拼车任务，推荐单独收运。' : '暂无可用运力，请查看派车限制。')
    : [esc(row.destination), companions && '同车任务 ' + companions].filter(Boolean).join(' · ')
  return {
    body:
      vehicleLoad(row, vehicle, busy, waiting ? '推荐车辆' : '执行车辆') +
      (row.phase === '在途' ? underway(row, trip) : '') +
      `<div class="lg-fields">${tiny('废物名称', row.waste)}${tiny('废物代码', row.code)}${tiny('所属园区', row.zone)}${tiny('预约日期', row.slot?.slice(0, 10))}</div>` +
      `<div class="lg-info">${icon('Info', 17)}<span>${hint}</span></div>`,
    action: actionFor(row, c, 'primary'),
  }
}

export function routeBoard(c, row) {
  const plan = previewTrip(row, c)
  const { available, trip } = plan
  const metric = row.routeMetric || 'km'
  const plans = { km: trip, mins: trip }
  const canChoose = row.playback === '预演' && c.can('调度员')
  if (canChoose) {
    const other = metric === 'km' ? 'mins' : 'km'
    plans[other] = routePlan(row, c, available?.busy, other)
  }
  const select = (metric) => c.act('setRoute', 'batches', row.id, { metric })
  const map = mapPanel(row, trip, c, { plans, metric, canChoose, select, saved: !!row.routeMetric })
  const card = row.phase === '已签收' ? receipt(row, c) : active(row, c, plan)
  const reassign =
    row.phase === '待收运' && c.can('调度员')
      ? btn('改派', () => offerAssignment(row, c, true), 'ghost compact')
      : ''
  return `<div class="lg-split">
   ${map}
   <aside class="panel lg-focus" aria-label="任务操作">
     ${notice(row, c)}${card.body}
     <div class="bar">
       <div class="flex">${btn('批次详情', () => c.detail(row.id), 'ghost compact')}${reassign}</div>
       ${card.action}
     </div>
   </aside>
 </div>`
}
