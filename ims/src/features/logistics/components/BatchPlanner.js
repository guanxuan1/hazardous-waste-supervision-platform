import { btn, clean, esc, event, icon, sum } from '../../../components/operations/ui.js'
import { batchPlan } from '../domain/batchPlan.js'
import { modes } from '../domain/routePlan.js'
import { vehicleLoad } from './VehicleLoad.js'
import { tons } from './shared.js'
import '../styles/vehicle-load.css'
import '../styles/batch-planner.css'

function remove(row, controls) {
  return `<button type="button" class="bp-remove" aria-label="移除 ${esc(row.id)}" title="移出本次调度"
    ${event(() => controls.remove(row.id))}>${icon('X', 16)}</button>`
}

function conflicts(blocked, controls) {
  if (!blocked.length) return ''
  return `<section class="bp-blocked">
    <h3>${icon('TriangleAlert', 17)} ${blocked.length} 批暂未分配，请调整勾选后统一派车</h3>
    ${blocked
      .map(
        ({ row, reason }) => `<div><span>${esc(row.id)} · ${esc(row.company)}</span>
      <span>${esc(reason)}</span>${remove(row, controls)}</div>`,
      )
      .join('')}
  </section>`
}

function comparison(plans, selected, select) {
  const same =
    plans[0].groups.length === plans[1].groups.length &&
    plans[0].groups.every(({ trip }, i) => trip.nodes.join() === plans[1].groups[i]?.trip.nodes.join())
  return `<div class="bp-compare" role="group" aria-label="选择路线策略">
    ${plans
      .map(
        (
          { metric, km, mins, feasible, newVehicles },
          i,
        ) => `<button type="button" aria-label="${modes[metric]}" aria-description="${km.toFixed(1)} 公里，${mins} 分钟"
          ${feasible ? '' : 'disabled'} aria-pressed="${selected.metric === metric}" ${event((e) => select(e, i))}>
      <span><i></i>${modes[metric]} <small>${feasible ? `新增${newVehicles}辆` : '无可行解'}</small></span>
      <span><b>${km.toFixed(1)}</b> 公里</span>
      <span><b>${mins}</b> 分钟</span>
    </button>`,
      )
      .join('')}
  </div>
  <p class="bp-note">${icon('Info', 15)} 先最少新增车辆，再优化增量里程或用时。显示涉及车辆从首站到处置点的合计，按模拟路网、每批作业 10 分钟估算。${same ? '两种策略的路线相同。' : ''}</p>`
}

function itinerary({ vehicle, trip, rows }, controls) {
  const jobIds = new Set(rows.map((row) => row.id))
  const existing = trip.stops.filter((row) => !jobIds.has(row.id))
  const added = { status: '待派车', amount: sum(rows, 'amount') }
  const { slot, waste, code, destination } = rows[0]
  const stops = trip.stops.map(
    (row, index) => `<li>
    <i>${index + 1}</i>
    <div><b>${esc(row.company)}</b><small>${esc(trip.eta[index])} · ${esc(row.id)} · ${tons(row.amount)}</small></div>
    ${jobIds.has(row.id) ? remove(row, controls) : '<span>已配载</span>'}
  </li>`,
  )
  return `<article class="bp-trip">
    <div>
      ${vehicleLoad(added, vehicle, existing, '本次 ' + rows.length + ' 批')}
      <p>预计作业 ${trip.service} 分钟 · ${trip.volumeChecked ? '已核容积' : '容积未核'}</p>
      <p>${icon('CalendarDays', 15)} ${esc(slot)}</p>
      <p>${icon('Package', 15)} ${esc(waste)} · ${esc(code)}</p>
    </div>
    <section>
      <h3>${trip.stops.length} 站收运 <span>${trip.km.toFixed(1)} 公里 · ${trip.mins} 分钟</span></h3>
      <ol>${stops.join('')}<li>${icon('MapPin', 21)}<b>${esc(destination)}</b></li></ol>
    </section>
  </article>`
}

export function confirmPlan(c, plan, controls) {
  const { groups, metric } = plan
  const count = groups.reduce((n, g) => n + g.rows.length, 0)
  const form = c.form(
    '确认批量派车',
    [],
    async () => {
      if (!c.can('调度员')) throw Error('请由调度员办理派车')
      return await controls.apply(groups)
    },
    '确认派车',
  )
  form.insertAdjacentHTML(
    'afterbegin',
    `<div class="bp-confirm">
    <strong>${modes[metric]} · ${count} 批 · ${groups.length} 辆车</strong>
    ${groups
      .map(
        ({ vehicle, rows }) => `<div>
      <b>${esc(vehicle.plate)} · ${esc(vehicle.driver)} · ${tons(sum(rows, 'amount'))}</b>
      <span>${esc(rows.map((row) => row.id).join('、'))}</span>
      <small>${esc(rows[0].slot)} · ${esc(rows[0].destination)}</small>
    </div>`,
      )
      .join('')}
    <p>确认后，以上任务将统一采用此路线策略，进入待收运阶段。</p>
  </div>`,
  )
}

export function batchPlanner(c, rows, controls) {
  if (!rows.length)
    return `<div class="bp-empty">
    ${icon('Layers', 32)}
    <h2>请选择待派车任务</h2>
    <p>勾选任务后，可按废物代码、预约时段和去向规划拼车路线。</p>
    ${btn('返回列表勾选', controls.back, 'primary')}
  </div>`

  const { plans, blocked } = batchPlan(c, rows, controls.output)
  const saved = new Set(rows.map((row) => row.routeMetric).filter(Boolean))
  let selected = saved.size === 1 && saved.has('mins') ? plans[1] : plans[0]
  if (!selected.feasible) selected = plans.find((p) => p.feasible) || selected
  const renderTrips = () => selected.groups.map((group) => itinerary(group, controls)).join('')
  function select(e, i) {
    if (selected === plans[i]) return
    selected = plans[i]
    const root = e.target.closest('.lg-batch-planner')
    root
      .querySelectorAll('.bp-compare button')
      .forEach((button, index) => button.setAttribute('aria-pressed', String(index === i)))
    const trips = root.querySelector('.bp-trips')
    trips.innerHTML = renderTrips()
    clean(trips)
  }
  const action = c.can('调度员')
    ? blocked.length
      ? '<button type="button" class="btn primary" disabled>批量派车</button>'
      : btn('批量派车', () => confirmPlan(c, selected, controls), 'primary')
    : '<small>请由调度员办理派车</small>'
  return `<section class="lg-batch-planner">
    <div class="bar">
      <h2>已选 ${rows.length} 批 · ${tons(sum(rows, 'amount'))}</h2>
      <div class="flex">${btn('调整勾选', controls.back, 'ghost')}${action}</div>
    </div>
    ${conflicts(blocked, controls)}
    ${plans.some((p) => p.limited) ? '<p class="bp-note">已达到搜索上限，仅展示搜索范围内的结果。</p>' : ''}
    <details class="bp-note"><summary>查看候选车辆与排除依据</summary>
      ${controls.output.candidates
        .map(
          (x) => `<p><b>${esc(x.id)}</b> · 候选 ${esc(x.plates.join('、') || '无')}<br>
      ${Object.entries(controls.output.excluded[x.id])
        .map(([plate, why]) => esc(plate + ' ' + why))
        .join('，')}</p>`,
        )
        .join('')}
    </details>
    ${
      selected.groups.length
        ? `
    ${comparison(plans, selected, select)}
    <h3>车辆安排</h3>
    <div class="bp-trips" aria-live="polite">${renderTrips()}</div>`
        : ''
    }
  </section>`
}
