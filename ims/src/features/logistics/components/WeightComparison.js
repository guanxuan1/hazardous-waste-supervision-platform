import { fmt } from '../../../components/operations/ui.js'
import { tons } from './shared.js'

export const weightScale = (rows) =>
  Math.max(1, Math.ceil(rows.reduce((max, row) => Math.max(max, row.amount, row.handover ?? 0), 0)))
export function comparison(row, peak) {
  const weighed = row.handover != null
  const diff = weighed ? +(row.handover - row.amount).toFixed(3) : null
  const delta = weighed ? (diff > 0 ? '+' : '') + fmt(diff) + ' 吨' : '待称重'
  const arc = (radius, n, color) =>
    `<circle cx="64" cy="64" r="${radius}" fill="none" pathLength="100" stroke-width="9" stroke="${color}" stroke-linecap="round" stroke-dasharray="${(100 * n) / peak} 100"/>`
  return `<div class="batch-inset weight-pair">
   <div class="weight-rings">
     <svg viewBox="0 0 128 128" aria-hidden="true">
      ${arc(57, peak, 'var(--at-line)')}${arc(43, peak, 'var(--at-line)')}
      ${arc(57, row.amount, 'var(--at-blue)')}${weighed ? arc(43, row.handover, 'var(--at-accent)') : ''}
     </svg>
     <span><small>${weighed ? '交接差值' : '交接状态'}</small><b>${delta}</b></span>
   </div>
   <div class="weight-values">
     <span>申报量</span><b>${tons(row.amount)}</b>
     <span>交接净重</span><b>${tons(row.handover)}</b>
   </div>
 </div>`
}

export function previewWeight(form, batch) {
  const input = form.elements.namedItem('handover')
  const panel = document.createElement('div')
  panel.className = 'weigh-preview'
  panel.setAttribute('aria-live', 'polite')
  form.prepend(panel)
  function update() {
    const handover = input.validity.valid && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null
    const row = { amount: batch.amount, handover }
    const peak = weightScale([row])
    panel.innerHTML = comparison(row, peak) + weightKey(peak)
  }
  input.addEventListener('input', update)
  update()
}

export const weightKey = (peak) =>
  `<div class="weight-key">满圈 ${peak} 吨 · 交接差值 = 交接净重 − 申报量</div>`
