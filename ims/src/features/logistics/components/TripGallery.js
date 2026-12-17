import { btn, esc, event, icon } from '../../../components/operations/ui.js'
import { points } from '../domain/roadNetwork.js'
import { tripPercent, sitePoint } from '../domain/routePlan.js'
import { tone } from './BatchCard.js'
import { tons } from './shared.js'

// Draw the same demonstration road network and selected strategy as the main map.
function routeImage(row, trip) {
  const path = trip.nodes.map((i) => points[i])
  const [endX, endY] = path.at(-1)
  const line = path.join(' ')
  return `<svg class="trip-image" viewBox="0 82 780 265.2" aria-hidden="true" preserveAspectRatio="none">
 <g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <polyline points="${line}" stroke="white" stroke-width="17"/>
  <polyline points="${line}" stroke="currentColor" stroke-width="8"/>
  ${row.status === '在途' ? `<polyline points="${line}" stroke="#122035" pathLength="100" stroke-dasharray="${tripPercent(row)} 100" stroke-width="8"/>` : ''}
 </g>
 ${trip.stops
   .map((stop) => {
     const [x, y] = points[sitePoint(stop)]
     return `<circle cx="${x}" cy="${y}" r="14" fill="white" stroke="currentColor" stroke-width="8"/>`
   })
   .join('')}
 <rect x="${endX - 14}" y="${endY - 14}" width="28" height="28" rx="5" stroke="white" stroke-width="5" fill="#182239"/>
 </svg>`
}

export function tripGallery(rows, context, selected, selectLabel, previewTrip, actionFor) {
  const tiles = rows.map((row) => {
    const { trip } = previewTrip(row, context)
    const active = row.id === selected
    const href = '#' + context.page + '/' + encodeURIComponent(row.id)
    const caption = active ? '地图已选' : selectLabel
    const percent = tripPercent(row)
    return `<article class="batch-card trip-tile" data-tone="${tone(row.status)}" data-batch="${esc(row.id)}" ${active ? 'aria-current="true"' : ''}>
     <a class="trip-target" href="${href}" ${
       active
         ? event((e) => {
             e.preventDefault()
             e.target.closest('.fleet-desk')?.scrollIntoView()
           })
         : ''
     } aria-label="${caption} ${esc(row.id)} ${esc(row.company)}">
       <div class="trip-stamp"><span>${esc(row.status)}</span><span>${esc(row.id)}</span></div>
       <div class="trip-mini">${routeImage(row, trip)}
         <span class="trip-lens">${icon(active ? 'CheckCircle2' : 'ArrowUpRight', 16)}${caption}</span>
       </div>
       <div class="trip-caption">
         <h3>${esc(row.company)}</h3>
         <span>${icon('MapPin', 15)}${esc(row.destination || '接收单位待确认')}</span>
       </div>
     </a>
     <div class="trip-driver">${icon('Truck', 16)}${esc(row.plate || '未派车')}<span>${esc(row.slot || '待预约')}</span></div>
     ${context.page === 'tracking' ? `<div class="trip-progress">模拟进度 <progress value="${percent}" max="100"></progress> ${percent}%</div>` : ''}
     <div class="trip-facts">
       <span>预计里程<b>${trip.km.toFixed(1)} km</b></span>
       <span>预计用时<b>${trip.mins} 分钟</b></span>
       <span>本批收运量<b>${tons(row.handover ?? row.amount)}</b></span>
     </div>
     <footer class="batch-foot">
       <span>${esc(row.waste)}</span>
       <div>${btn('详情', () => context.detail(row.id), 'ghost compact')}${actionFor(row, context)}</div>
     </footer>
   </article>`
  })
  return `<div class="batch-deck">${tiles.join('')}</div>`
}
