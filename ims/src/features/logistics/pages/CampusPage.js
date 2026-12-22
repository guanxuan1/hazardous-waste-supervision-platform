import { btn, clean, esc, event, icon, kv, link, sum } from '../../../components/operations/ui.js'
import { ribbon } from '../../shared/record-cards.js'
import { info, workArea, tons } from '../components/shared.js'
import { requestPlan } from '../domain/requestPlan'
import { batchPlan } from '../domain/batchPlan.js'
import { forecastBySite } from '../domain/forecast.js'
import { routePlan, sitePoint, tripPercent } from '../domain/routePlan.js'
import { points, cityPoint, cityView } from '../domain/roadNetwork.js'
import { confirmPlan } from '../components/BatchPlanner.js'
import '../../shared/extensions.css'
import '../styles/campus.css'
import '../styles/batch-planner.css'

const path = (trip, preview = false) =>
  `<polyline points="${trip.nodes.map((n) => points[n]).join(' ')}" class="${preview ? 'campus-preview' : 'campus-road'}"/>`
function marker([x, y], label, kind, action, city, title, task) {
  const hint = task
    ? `data-vehicle-task="${esc(task)}" aria-label="${esc(title)}"`
    : `title="${esc(title || '模拟车辆')}"`
  return `<button type="button" ${hint} style="left:${city ? x / 10 : (100 * x) / 780}%;top:${city ? y / 7.4 : (100 * (y - 82)) / 265.2}%" class="campus-point ${kind}" ${event(action)}>${label}</button>`
}
function location(trip, ratio) {
  const at = ratio * (trip.nodes.length - 1)
  const from = points[trip.nodes[Math.floor(at)]],
    to = points[trip.nodes[Math.ceil(at)]]
  return from.map((start, i) => start + (to[i] - start) * (at % 1))
}
function openSites(c, group) {
  c.modal(
    '点位与预约',
    group
      .map((s) => {
        const records = c.data.batches.filter((r) => r.site === s.site && r.company === s.company)
        const alerts = c.data.alerts.filter(
          (a) => a.status !== '已办结' && (a.source === s.id || records.some((b) => b.id === a.batch)),
        )
        return `<h3>${esc(s.company)} · ${esc(s.site)}</h3>${kv([
          ['代码', s.code],
          ['暂存点', s.storage],
          ['暂存液位', s.level + '%'],
          ['周预测', tons(s.week)],
          ['预测依据', s.basis],
          ['待安排', tons(s.qty)],
        ])}
    <div class="flex">${link('改造档案', 'labs/' + s.id)}${link('收运周计划', 'weekly/' + s.id)}
    ${records
      .slice(0, 3)
      .map((r) => btn(esc(r.id + ' · ' + r.status), () => c.detail(r.id)))
      .join('')}
    ${alerts.map((a) => btn(esc(a.type), () => c.alert(a), 'ghost warn')).join('')}</div>`
      })
      .join(''),
  )
}

export default function CampusPage(c) {
  const d = c.data,
    pending = d.batches.filter((r) => r.status === '待派车')
  const city =
    d.companies.some((c) => c.scenario === 'dongguan') || d.batches.some((b) => cityPoint(b.company) != null)
  const selected = new Set(pending.filter((r) => !c.pageId || r.id === c.pageId).map((r) => r.id))
  const grouped = new Map()
  for (const row of forecastBySite(c)) {
    if (city && cityPoint(row.company) == null) continue
    const node = sitePoint(row)
    if (!grouped.has(node)) grouped.set(node, [])
    grouped.get(node).push({ ...d.sites.find((s) => s.id === row.id), ...row })
  }
  const active = d.batches.filter((r) => ['已派车', '在途'].includes(r.status))
  const trips = Array.from(new Set(active.map((b) => b.plate)), (plate) => {
    const rows = active.filter((b) => b.plate === plate)
    const row = rows.find((b) => b.status === '在途') ?? rows[0]
    const vehicle = d.vehicles.find((v) => v.plate === plate)
    return { row, rows, vehicle, trip: routePlan(row, c) }
  })
  const openVehicle = ({ row, rows, vehicle, trip }) =>
    c.modal(
      row.plate + ' · 模拟位置',
      kv([
        ['司机', row.driver],
        ['任务数', rows.length],
        ['核载', tons(vehicle?.capacity)],
        ['当前配载', tons(rows.reduce((n, b) => n + (b.handover ?? b.amount), 0))],
        ['路线', trip.summary],
        ['进度', tripPercent(row) + '%'],
      ]) +
        `<div class="flex">${rows.map((r) => link(esc(r.id) + ' · 查看轨迹', 'dispatch/' + r.id)).join('')}</div>`,
    )
  const head = ribbon([
    ['weekly', 'MapPin', '点位', d.sites.length, '个'],
    ['dispatch', 'Route', '待派车', pending.length, '批'],
    ['driver', 'Truck', '执行车辆', trips.length, '辆'],
    ['alerts/open', 'ShieldAlert', '未办结', d.alerts.filter((a) => a.status !== '已办结').length, '单'],
  ])
  function stations() {
    return Array.from(grouped, ([n, sites]) => {
      const activeAlerts = d.alerts.filter(
        (a) =>
          a.status !== '已办结' &&
          sites.some(
            (s) =>
              a.source === s.id ||
              d.batches.some((r) => r.id === a.batch && r.company === s.company && r.site === s.site),
          ),
      )
      const load = sites.some((s) => s.week != null) ? tons(sum(sites, 'week')) : '样本不足'
      return marker(
        points[n],
        `${icon('MapPin', 16)}${city ? '' : sites.length}<small>${load}</small>${activeAlerts.length ? `<b>${activeAlerts.length}</b>` : ''}`,
        'campus-site',
        () => openSites(c, sites),
        city,
        sites[0].company,
      )
    }).join('')
  }
  let metric = 0
  let query
  function show(rows, output) {
    const { plans, blocked } = batchPlan(c, rows, output)
    if (!plans[metric].feasible && plans[1 - metric].feasible) metric = 1 - metric
    const chosen = plans[metric]
    const confirm = () =>
      confirmPlan(c, chosen, {
        apply: () =>
          c.act('adoptPlan', 'batches', '', {
            ids: rows.map((r) => r.id).sort(),
            metric: chosen.metric,
          }),
      })
    return `<div class="campus-strategies">${plans
      .map(
        (p, i) =>
          `<button type="button" ${p.feasible ? '' : 'disabled'} aria-pressed="${metric === i}" ${event(
            () => {
              metric = i
              paint(rows, output)
            },
          )}>${i ? '用时最短' : '里程最短'}<b>${p.km.toFixed(1)} km</b>${p.mins} 分钟</button>`,
      )
      .join('')}</div>
     ${chosen.groups.map((g) => `<div class="campus-trip"><b>${esc(g.vehicle.plate)} · ${tons(sum(g.trip.stops, 'amount'))} / ${tons(g.vehicle.capacity)}</b><span>${esc(g.trip.order.join(' → '))}</span></div>`).join('')}
     ${blocked.map(({ row, reason }) => `<p class="hint warning">${esc(row.id + ' · ' + reason)}</p>`).join('')}
     ${chosen.limited ? '<p class="hint warning">已达到搜索上限，仅展示搜索范围内的结果。</p>' : ''}
     ${chosen.feasible && !blocked.length && c.can('调度员') ? btn('确认方案 · 派车 ' + selected.size + ' 批', confirm, 'primary') : ''}
     <template>${chosen.groups.map((g) => path(g.trip, true)).join('')}</template>`
  }
  let grid
  function paint(rows, output) {
    if (!grid?.isConnected) return
    const panel = grid.querySelector('.campus-options')
    panel.innerHTML = show(rows, output)
    grid.querySelector('.campus-draft').innerHTML = panel.querySelector('template').innerHTML
    clean(panel)
  }
  async function refresh() {
    grid ??= document.querySelector('.fleet-shell[data-page="campus"] .campus-grid')
    if (!grid?.isConnected) return
    query?.abort()
    const ctrl = (query = new AbortController())
    const rows = pending.filter((r) => selected.has(r.id))
    grid.querySelector('.campus-draft').replaceChildren()
    const panel = grid.querySelector('.campus-options')
    panel.textContent = rows.length ? '正在计算建议方案…' : '请选择下方预约'
    if (!rows.length) return
    try {
      const output = await requestPlan(
        rows
          .map((r) => r.id)
          .sort()
          .join(','),
        ctrl.signal,
      )
      if (ctrl.signal.aborted || !panel.isConnected) return
      if (output.version !== c.version) throw Error('数据已更新，请刷新后重新计算')
      paint(rows, output)
    } catch (err) {
      if (!ctrl.signal.aborted && panel.isConnected) panel.textContent = err.message
    }
  }
  queueMicrotask(refresh)
  const layers = ['暂存点', '周预测', '预警数', '执行车辆', '执行路线', '预演路线']
  return workArea(
    head,
    `<div class="bar ext-tip"><h2>调度预演</h2><div class="flex">${layers
      .map(
        (title, i) =>
          `<label><input type="checkbox" checked ${event((e) =>
            e.target
              .closest('.workspace')
              .querySelector('.campus-map')
              .classList.toggle('off-' + i, !e.target.checked),
          )}> ${title}</label>`,
      )
      .join('')}</div></div>
 <section class="campus-grid"><div class="campus-map"><div class="campus-canvas ${city ? 'dg-base' : ''}" >
   <svg viewBox="${city ? cityView : '0 82 780 265.2'}"  preserveAspectRatio="none" aria-hidden="true">${trips.map((t) => path(t.trip)).join('')}<g class="campus-draft"></g></svg>
   ${
     city
       ? d.companies
           .filter((o) => o.type === '处置单位' && cityPoint(o.name) != null)
           .map((o) =>
             marker(
               points[cityPoint(o.name)],
               icon('Building2', 14),
               'campus-destination',
               () => c.go('trace/' + o.id),
               true,
               o.name,
             ),
           )
           .join('')
       : ''
   }
   ${stations()}
   ${trips.map((t, i) => marker(location(t.trip, t.row.status === '在途' ? tripPercent(t.row) / 100 : 0.04), icon('Truck', 17) + esc(t.row.plate), 'campus-vehicle v-' + (i % 3), () => openVehicle(t), city, t.row.plate, t.row.id)).join('')}
 </div></div><div class="campus-options" aria-live="polite"></div></section>`,
    info(
      (city
        ? '东莞道路数据 © OpenStreetMap contributors · ODbL。车速与车辆位置为模拟，路线仅供测试。'
        : '模拟路网与车辆位置。') +
        '蓝线为执行路线，橙色虚线为预演。点击点位或车辆查看详情。实际派车前需确认。',
    ),
    `<div class="bar"><h2>待派预约</h2>${link('进入任务工作台', 'dispatch')}</div><div class="campus-jobs">${
      pending
        .map(
          (r) =>
            `<label><input type="checkbox" ${selected.has(r.id) ? 'checked' : ''} ${event((e) => {
              if (e.target.checked) selected.add(r.id)
              else selected.delete(r.id)
              refresh()
            })}><span>${esc(r.company)} · ${tons(r.amount)}<small>${esc(r.id + ' · ' + r.slot)}</small></span></label>`,
        )
        .join('') || '暂无待派车预约'
    }</div>`,
  )
}
