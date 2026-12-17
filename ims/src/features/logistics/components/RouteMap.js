import { esc, event, icon } from '../../../components/operations/ui.js'
import { points } from '../domain/roadNetwork.js'
import { mode, modes, setRouteMode, sitePoint, tripPercent } from '../domain/routePlan.js'
import { tiny, tons } from './shared.js'
import { setupMap } from './routePlayback.js'

export function mapPanel(r, trip, c) {
  queueMicrotask(setupMap)
  const way = trip.nodes.map((index) => points[index])
  const control = (ic, txt, factor) =>
    `<button type="button" data-zoom="${factor}" aria-label="${txt}" title="${txt}">${icon(ic, 17)}</button>`
  const p = tripPercent(r)
  return `<section class="panel lg-map"><div class="bar"><h2>${r.status === '在途' ? '在途轨迹' : '路线预演'}</h2>
    <div class="lg-toggle">${Object.entries(modes)
      .map(
        ([m, t]) =>
          `<button aria-pressed="${m === mode}" type="button" ${event(() => {
            setRouteMode(m)
            c.refresh()
          })}>${t}</button>`,
      )
      .join('')}</div></div>
    <div class="lg-mapframe"><div class="lg-canvas"><div class="lg-plane">
      <svg viewBox="0 82 780 265.2" preserveAspectRatio="none" width="100%" height="100%">
      <polyline points="${way.join(' ')}" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>
      <polyline class="lg-road" points="${way.join(' ')}" fill="none" stroke="#126c48" stroke-width="5.5" stroke-linejoin="round"/>
      <polyline points="${way.join(' ')}" fill="none" stroke="#c8fa78" stroke-width="2" stroke-dasharray="6 28"/>
      <circle cx="${way[0][0]}" cy="${way[0][1]}" r="8" fill="#143c29" stroke="#fff" stroke-width="2.7"/>
      <rect x="${way.at(-1)[0] - 7}" y="${way.at(-1)[1] - 7}" width="14" height="14" rx="3" fill="#d87432" stroke="#fff" stroke-width="2.4"/>
      </svg>
      ${trip.stops
        .map((stop, i) => {
          const [x, y] = points[sitePoint(stop)]
          return `<button type="button" class="lg-waypoint" style="left:${x / 7.8}%;top:${(y - 82) / 2.652}%" aria-label="站点 ${i + 1} ${esc(stop.company)}" title="${esc(stop.company)}" ${event(() => c.detail(stop.id))}>${i + 1}</button>`
        })
        .join('')}
      <div class="lg-truck" title="${esc(r.plate || '待派车')}">${icon('Truck', 21)}</div>
    </div></div><div class="lg-zoom">${control('Plus', '放大地图', 0.5)}${control('Minus', '缩小地图', -0.5)}${control('Crosshair', '复位', 0)}</div>
    <small>模拟点位与轨迹</small></div>
    <div class="lg-play"><button class="btn compact" type="button" data-play>${icon('Play', 15)}轨迹回放</button>
    <input type="range" aria-label="回放进度" min="0" max="100" step="0.1" value="${p}"><output>${p}%</output></div>
    <div class="lg-stops">${trip.order.map((s, i) => `${i ? icon('ArrowRight', 17) : ''}${trip.stops[i] ? `<button type="button" ${event(() => c.detail(trip.stops[i].id))}>${i + 1}　${esc(s)}</button>` : `<b>${esc(s)}</b>`}`).join('')}</div>
    <div class="lg-meta">${tiny('预计里程', trip.km.toFixed(1) + ' 公里')}${tiny('预计行驶时间', trip.mins + ' 分钟')}${tiny('本批收运量', tons(r.handover ?? r.amount))}${tiny('预约时段', r.slot?.slice(11))}</div>
  </section>`
}
