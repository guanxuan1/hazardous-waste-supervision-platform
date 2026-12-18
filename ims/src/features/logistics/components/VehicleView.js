import { esc, event, icon } from '../../../components/operations/ui.js'
import { vehicleLoad } from './VehicleLoad.js'
import { tons } from './shared.js'
import '../styles/fleet-vehicles.css'

function vehicleCard(v, rows, pick) {
  const active = rows.filter((r) => ['待收运', '在途'].includes(r.phase))
  const first = active[0]
  const state =
    v.status !== '在线' ? '离线' : active.some((r) => r.phase === '在途') ? '在途' : first ? '待收运' : '空闲'
  const signals = active.filter((r) => r.exception).length
  const chart = first
    ? vehicleLoad(first, v, active.slice(1), '执行车辆')
    : `<div class="van-rest">
   ${icon('Truck', 30)}<div><b>${esc(v.plate)}</b><span>${esc(v.driver || '未绑定司机')} · 核载 ${tons(v.capacity)}</span></div>
  </div>`
  const task = (r) => `<button type="button" ${event(() => pick(r.id))}>
  <span><small>${esc(r.id)} · ${r.phase}${r.exception ? ' · 异常' : ''}</small>${esc(r.company)}</span>
  ${icon('ArrowUpRight', 18)}
 </button>`
  const history = rows.filter((r) => r.phase === '已签收')
  return `<article class="van-card" data-state="${state}" data-search="${esc(v.plate + ' ' + v.driver + ' ' + rows.map((r) => r.id).join(' '))}">
  <header><span>${state}${signals ? ' · ' + signals + ' 项异常' : ''}</span><small>${active.length} 批执行中</small></header>
  ${chart}
  <div class="van-jobs">${active.map(task).join('')}</div>
  ${history.length ? `<details><summary>历史签收 · ${history.length} 批</summary><div class="van-jobs">${history.map(task).join('')}</div></details>` : '<small>暂无签收记录</small>'}
 </article>`
}

export function vehicleView(c, rows, pick) {
  const byPlate = new Map()
  for (const r of rows) {
    if (!r.plate) continue
    if (!byPlate.has(r.plate)) byPlate.set(r.plate, [])
    byPlate.get(r.plate).push(r)
  }
  const order = (v) =>
    v.status !== '在线'
      ? 3
      : byPlate.get(v.plate)?.some((r) => r.phase === '在途')
        ? 0
        : byPlate.get(v.plate)?.some((r) => r.phase === '待收运')
          ? 1
          : 2
  const fleet = [...c.data.vehicles].sort((a, b) => order(a) - order(b))
  queueMicrotask(() => {
    const view = document.querySelector('.fleet-shell[data-page="dispatch"] .van-view')
    if (!view) return
    const field = view.querySelector('input')
    const state = view.querySelector('select')
    const filter = () => {
      let count = 0
      for (const card of view.querySelectorAll('.van-card')) {
        card.hidden = !(
          card.dataset.search.toLowerCase().includes(field.value.trim().toLowerCase()) &&
          (!state.value || state.value === card.dataset.state)
        )
        if (!card.hidden) count++
      }
      view.querySelector('output').textContent = count + ' 辆'
      view.querySelector('.empty').hidden = count !== 0
    }
    field.oninput = filter
    state.onchange = filter
    filter()
  })
  return `<section class="van-view">
   <header><h1>车辆视图 <output aria-live="polite"></output></h1>
    <div class="flex filters"><label class="lookup">${icon('Search', 16)}<input type="search" aria-label="搜索车牌、司机或批次" placeholder="搜索车牌、司机或批次"></label>
    <select aria-label="车辆状态"><option value="">全部车辆</option>${['在途', '待收运', '空闲', '离线'].map((s) => `<option>${s}</option>`).join('')}</select></div>
   </header>
   <div class="batch-deck">${fleet.map((v) => vehicleCard(v, byPlate.get(v.plate) || [], pick)).join('')}</div>
   <div class="empty" hidden>没有符合条件的车辆</div>
 </section>`
}
