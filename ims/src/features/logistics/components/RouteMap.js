import { esc, event, icon } from '../../../components/operations/ui.js'
import { points, isCity, mapBox } from '../domain/roadNetwork.js'
import { modes, sitePoint, tripPercent } from '../domain/routePlan.js'
import { tiny, tons } from './shared.js'

function difference(metric, plans) {
  const { km, mins } = plans
  if (metric === 'mins') {
    const minutes = km.mins - mins.mins
    return minutes === 0 ? '用时相同' : `${minutes > 0 ? '快' : '慢'} ${Math.abs(minutes)} 分钟`
  }
  const distance = Number(mins.km.toFixed(1)) - Number(km.km.toFixed(1))
  return distance === 0 ? '里程相同' : `${distance > 0 ? '少' : '多'} ${Math.abs(distance).toFixed(1)} km`
}

function strategies({ plans, metric, saved, select }, same) {
  const buttons = Object.entries(modes).map(([key, name]) => {
    const plan = plans[key]
    const selected = saved && metric === key
    const action = selected ? icon('CircleCheck', 15) + '已选' : '选用'
    const compare = same ? '' : `<span class="lg-route-difference">${difference(key, plans)}</span>`
    const choose = selected ? 'aria-disabled="true"' : event(() => select(key))
    return `<button type="button" data-strategy="${key}" aria-label="${name}" aria-describedby="lg-estimate-${key}"
         aria-pressed="${selected}" ${choose}>
      <span class="lg-route-name">${icon(key === 'km' ? 'Route' : 'Gauge', 17)}${name}</span>
      <span class="lg-route-action">${action}</span>
      <span id="lg-estimate-${key}" class="lg-route-estimate">
        <b>${plan.km.toFixed(1)} km</b><span>${plan.mins} 分钟</span>${compare}
      </span>
    </button>`
  })
  return `<div class="lg-strategies" role="group" aria-label="选择本批次的路径策略">${buttons.join('')}</div>`
}

export function mapPanel(r, trip, c, options) {
  const mode = r.playback
  const live = mode === '实时'
  const { plans, metric, canChoose } = options
  const same = canChoose && plans.km.nodes.join() === plans.mins.nodes.join()
  const route = same ? '两种策略路线相同' : modes[metric]
  const p = tripPercent(r)
  const way = trip.nodes.map((index) => points[index])
  const control = (ic, txt, factor) =>
    `<button type="button" data-zoom="${factor}" aria-label="${txt}" title="${txt}">${icon(ic, 17)}</button>`
  return `<section class="panel lg-map" aria-label="路线${mode}" data-trip="${esc(r.id)}" data-mode="${esc(mode)}" data-minutes="${trip.mins}">
    ${canChoose ? strategies(options, same) : ''}
    <div class="lg-mapframe ${isCity(trip) ? 'dg-base' : ''}"><div class="lg-canvas"><div class="lg-plane" data-via="${trip.nodes.join(',')}">
      <svg aria-hidden="true" viewBox="${mapBox(trip)}" preserveAspectRatio="none" width="100%" height="100%">
      <polyline points="${way.join(' ')}" fill="none" stroke="var(--at-bg)" stroke-width="9" stroke-linejoin="round"/>
      <polyline class="lg-road" points="${way.join(' ')}" fill="none" stroke="var(--at-blue)" stroke-width="5.5" stroke-linejoin="round"/>
      <polyline points="${way.join(' ')}" fill="none" stroke="var(--at-panel)" stroke-width="2" stroke-dasharray="6 28"/>
      <polyline class="lg-trail" points="${way.join(' ')}" pathLength="100" stroke-dasharray="${p} 100" fill="none" stroke="var(--at-accent)" stroke-width="5.5" stroke-linejoin="round"/>
      <circle cx="${way[0][0]}" cy="${way[0][1]}" r="8" fill="var(--at-accent)" stroke="var(--at-bg)" stroke-width="2.7"/>
      <rect x="${way.at(-1)[0] - 7}" y="${way.at(-1)[1] - 7}" width="14" height="14" rx="3" fill="var(--at-warn)" stroke="var(--at-bg)" stroke-width="2.4"/>
      </svg>
      ${trip.stops
        .map((stop, i) => {
          const [x, y] = points[sitePoint(stop)]
          return `<button type="button" class="lg-waypoint" style="left:${isCity(trip) ? x / 10 : x / 7.8}%;top:${isCity(trip) ? y / 7.4 : (y - 82) / 2.652}%" aria-label="站点 ${i + 1} ${esc(stop.company)}" title="${esc(stop.company)}" ${event(() => c.detail(stop.id))}>${i + 1}</button>`
        })
        .join('')}
      <div class="lg-truck" ${r.plate ? `tabindex="0" data-vehicle-task="${esc(r.id)}" data-km="${trip.km}" aria-label="${esc(r.plate)}"` : 'title="待派车"'}>${icon('Truck', 21)}</div>
    </div></div><div class="lg-zoom">${control('Plus', '放大地图', 0.5)}${control('Minus', '缩小地图', -0.5)}${control('Crosshair', '复位', 0)}</div>
    <small>${live ? '模拟定位' : '模拟轨迹'} · ${route}${isCity(trip) ? ' · © OpenStreetMap contributors' : ''}</small></div>
    <div class="lg-play"><button class="btn compact" type="button" data-play>${icon(live ? 'Pause' : 'Play', 15)}${mode}</button>
    <input type="range" aria-label="${mode}进度" min="0" max="100" step="0.1" value="${p}"><output aria-live="off">${p}%</output></div>
    <div class="lg-stops">${trip.order.map((s, i) => `${i ? icon('ArrowRight', 17) : ''}${trip.stops[i] ? `<button type="button" ${event(() => c.detail(trip.stops[i].id))}>${i + 1}　${esc(s)}</button>` : `<b>${esc(s)}</b>`}`).join('')}</div>
    <div class="lg-meta">${tiny('预计里程', trip.km.toFixed(1) + ' 公里')}${tiny('预计行驶时间', trip.mins + ' 分钟')}${tiny('本批收运量', tons(r.handover ?? r.amount))}${tiny('预约时段', r.slot?.slice(11))}</div>
  </section>`
}
