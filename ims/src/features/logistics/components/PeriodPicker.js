import { esc } from '../../../components/operations/ui.js'
import { minutes } from '../domain/period.js'

export function previewPeriods(form, batches) {
  const day = form.elements.namedItem('day')
  const period = form.elements.namedItem('period')
  const panel = document.createElement('div')
  panel.className = 'lg-periods'
  panel.innerHTML = `<div>当天已有预约 <small>跨时段的批次分别计入</small></div>
    <div role="group" aria-label="按当日预约批次选择时段">${Array.from(period.options)
      .map(
        (o) =>
          `<button type="button" data-period="${esc(o.value)}"><b></b><span>${esc(o.value.slice(0, 5))}–</span><span>${esc(o.value.slice(-5))}</span></button>`,
      )
      .join('')}</div>`
  period.closest('.field').after(panel)
  const buttons = panel.querySelectorAll('button')
  function update() {
    const booked = batches
      .filter((r) => r.slot?.startsWith(day.value + ' '))
      .map((r) => minutes(r.slot.slice(11)))
      .filter(Boolean)
    const counts = Array.from(buttons, (button) => {
      const [start, end] = minutes(button.dataset.period)
      return booked.filter(([a, b]) => a < end && b > start).length
    })
    const peak = Math.max(1, ...counts)
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(button.dataset.period === period.value))
      button.querySelector('b').textContent = day.value ? counts[i] + ' 批' : '—'
      button.style.setProperty('--booked', (counts[i] / peak) * 100 + '%')
    })
  }
  for (const button of buttons)
    button.onclick = () => {
      period.value = button.dataset.period
      period.dispatchEvent(new Event('change', { bubbles: true }))
    }
  period.addEventListener('change', update)
  day.addEventListener('input', update)
  update()
}
