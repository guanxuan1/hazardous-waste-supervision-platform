import { esc, fmt } from '../../../components/operations/ui.js'
import { tons } from './shared.js'

const wheel = (x) => `<g transform="translate(${x} 65)">
    <circle r="13" fill="var(--at-bg)" stroke="#4b7180"/><circle r="8.5" fill="#688b9b"/>
    <circle r="6" fill="var(--at-ink)"/><circle r="3" fill="var(--at-panel)"/>
  </g>`

// Draw in one coordinate system. The 220-unit cargo bay is the full rated capacity.
// The hatch sits under the loaded area so even a very narrow segment stays to scale.
const hatching = Array.from({ length: 33 }, (_, i) => `M${i * 8} 0l-42 42`).join('')
function truck(current, others, capacity) {
  const total = current + others
  const scale = 220 / Math.max(total, capacity)
  const width = current * scale
  const marker = capacity * scale
  return `<svg class="lg-payload-truck" aria-hidden="true" viewBox="0 0 312 80">
    <path d="M1 78H311" stroke="#496779"/>
    <rect x="6" y="5" width="226" height="50" rx="4" fill="var(--at-bg)" stroke="#7191a4"/>
    <svg x="9" y="9" width="220" height="42" overflow="hidden">
      <rect width="220" height="42" class="lg-space-free"/>
      <path d="${hatching}" stroke="var(--load-hatch)" stroke-width="1.4"/>
      <rect class="lg-space-current" width="${width}" height="42"/>
      <rect class="lg-space-others" x="${width}" width="${others * scale}" height="42"/>
      <path d="M55 0v4m55-4v4m55-4v4M55 42v-4m55 4v-4m55 4v-4" stroke="var(--at-bg)" stroke-width="1.5"/>
      ${total > capacity ? `<path d="M${marker} 0v42" stroke="#bf341f" stroke-width="3"/>` : ''}
    </svg>
    <path d="M8 55h292v8H8zM3 60h10v7H3z" fill="#547187"/>
    <path d="M14 65v-1a21 21 0 0 1 21-16h31a21 21 0 0 1 21 16v1H14Z" fill="#364d59" transform="translate(0 3)"/>
    <path d="M96 56h66v10H96zM173 56h46v10h-46z" fill="#8495b6"/>
    <path d="M101 59h56M178 59h36" stroke="#d9e5f8" stroke-width="2"/>
    <path d="M109 56v10m40-10v10m36-10v10m22-10v10" stroke="#40506e" stroke-width="3"/>
    <path d="M238 57V14a5 5 0 0 1 5-5h11q16 0 27 12l15 17q8 3 8 10v14h-14a18 18 0 0 0-36 0h-16Z" fill="#354e63" stroke="var(--at-blue)"/>
    <path d="M245 19h25q4 0 8 4l12 15h-45z" fill="var(--at-blue)"/>
    <path d="M270 18l6 21" stroke="#354e63" stroke-width="3"/>
    <path d="M245 43h8m42 8h9m-9 4h9M237 57h13" stroke="#8ba1c8" stroke-width="2"/>
    <path d="M296 44h7v4h-7zM5 54h5v5H5z" fill="#f5b355"/>
    <path d="M289 60h19v6h-19z" fill="#465472"/>
    ${wheel(35)}${wheel(66)}${wheel(272)}
  </svg>`
}

function legend(key, label, weight) {
  return `<div><dt><i class="lg-space-${key}"></i>${label}</dt><dd>${tons(weight)}</dd></div>`
}

function percent(total, capacity) {
  const rate = (total / capacity) * 100
  if (rate > 0 && rate < 0.1) return '&lt;0.1%'
  if (rate > 99.9 && rate < 100) return '&gt;99.9%'
  if (rate > 100 && rate < 100.1) return '&gt;100%'
  return +rate.toFixed(1) + '%'
}

// Historical trips have no snapshot of other cargo on board. Never use today's fleet for them.
export function vehicleLoad(batch, vehicle, busy, label) {
  const pending = batch.status === '待派车'
  const finished = ['已签收', '已处置'].includes(batch.status)
  const plate = pending ? vehicle?.plate : batch.plate
  const driver = pending ? vehicle?.driver : batch.driver
  const details = `<div class="lg-payload-name">
    <span>${esc(label)}${plate ? ' · ' + esc(driver || '未记录司机') : ''}</span>
    <b>${esc(plate || (pending ? '暂无可用运力' : '未记录车牌'))}</b>
  </div>`
  const summary = (text) =>
    `<section class="lg-payload lg-payload-summary">${details}<span>${text}</span></section>`
  if (finished) return summary(`交接 ${tons(batch.handover)} · 签收 ${tons(batch.received)}`)
  if (!vehicle) return summary(pending ? '派车时可核对车辆限制' : '暂无车辆载重档案')

  const capacity = Number(vehicle.capacity)
  const current = Number(batch.handover ?? batch.amount)
  const loads = busy.map((row) => Number(row.handover ?? row.amount))
  if (![capacity, current, ...loads].every((n) => Number.isFinite(n) && n > 0)) {
    return summary('载重或批次重量不完整')
  }
  // Match the dispatch plan's 0.001-ton precision before comparing the net balance.
  const others = +loads.reduce((sum, n) => sum + n, 0).toFixed(3)
  const total = +(current + others).toFixed(3)
  const remaining = +(capacity - total).toFixed(3)
  const rate = percent(total, capacity)
  const estimated = batch.handover == null || busy.some((row) => row.handover == null)
  const status = estimated ? '预计配载率' : '配载率'
  return `<section class="lg-payload" aria-label="${esc(label)}配载">
    <div class="lg-payload-head">
      ${details}
      <div class="lg-payload-rate">
        <span>${status} · ${fmt(total, 0)} / ${fmt(capacity, 0)} 吨</span>
        <strong>${rate}</strong>
      </div>
    </div>
    ${truck(current, others, capacity)}
    <dl class="lg-payload-key">
      ${legend('current', '本批', current)}
      ${legend('others', '已配载', others)}
      ${remaining < 0 ? legend('excess', '超载', -remaining) : legend('free', '剩余', remaining)}
    </dl>
  </section>`
}
