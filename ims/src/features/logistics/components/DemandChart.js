import { clean, esc, event, icon } from '../../../components/operations/ui.js'
import { tons } from './shared.js'

// Keep one vertical scale across all pages of the current search.
function scaleFor(rows) {
  const peak = rows.reduce((max, r) => Math.max(max, r.qty, r.week ?? 0), 0) || 1
  const magnitude = 10 ** Math.floor(Math.log10(peak / 5))
  const factor = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * magnitude * 5 >= peak)
  const step = factor * magnitude
  const intervals = Math.ceil(peak / step)
  return {
    ceiling: step * intervals,
    ticks: Array.from({ length: intervals + 1 }, (_, i) => i * step),
  }
}

const label = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, useGrouping: false })
const tickLabel = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 5, useGrouping: false })

function bar(value, ceiling, kind) {
  const text = value == null ? '—' : value > 0 && value < 0.001 ? '&lt;0.001' : label.format(value)
  const height = value == null ? 0 : (value / ceiling) * 100
  return `<span class="demand-column ${kind}" style="height:${height}%">
    <span class="demand-value">${text}</span>
  </span>`
}

function summary(r, frequency, actions) {
  const prediction = r.week == null ? '样本不足' : tons(r.week)
  return `<div class="demand-location">
      <span>${icon('MapPin', 15)}${esc(r.zone)}</span><span>${esc(r.code)}</span>
    </div>
    <div class="demand-name"><h3>${esc(r.site)}</h3><p>${esc(r.company)}</p></div>
    <div class="demand-amounts">
      <div><span class="demand-key">待安排</span><strong>${tons(r.qty)}</strong></div>
      <div><span class="demand-key projected">下周预测</span><strong>${prediction}</strong></div>
    </div>
    <div class="demand-notes">
      <div><span>计算依据</span><b>${esc(r.basis)} · ${r.history.length} 批</b></div>
      <div><span>待安排批次</span><b>${r.pending.length} 批</b></div>
      <div><span>建议频次</span><b>${esc(frequency(r))}</b></div>
    </div>
    ${actions(r)}`
}

export function demandChart(pageRows, filteredRows, frequency, actions) {
  if (!pageRows.length) return ''
  const { ceiling, ticks } = scaleFor(filteredRows)
  const hasMissing = pageRows.some((r) => r.week == null)

  let active = 0
  function select(e, index) {
    const root = e.target.closest('.demand-view')
    const buttons = root.querySelectorAll('.demand-site')
    const scroll = root.querySelector('.demand-scroll')
    buttons[active].setAttribute('aria-pressed', 'false')
    active = (index + buttons.length) % buttons.length
    const button = buttons[active]
    button.setAttribute('aria-pressed', 'true')
    if (
      button.offsetLeft < scroll.scrollLeft ||
      button.offsetLeft + button.offsetWidth > scroll.scrollLeft + scroll.clientWidth
    ) {
      scroll.scrollLeft = button.offsetLeft - (scroll.clientWidth - button.offsetWidth) / 2
    }
    // Replacing just the summary keeps keyboard focus on the chart.
    const panel = root.querySelector('.demand-summary')
    panel.innerHTML = summary(pageRows[active], frequency, actions)
    clean(panel)
  }

  const arrows =
    pageRows.length > 1
      ? `<div class="demand-move">
        <button type="button" aria-label="上一点位" ${event((e) => select(e, active - 1))}>${icon('ChevronRight', 17)}</button>
        <button type="button" aria-label="下一点位" ${event((e) => select(e, active + 1))}>${icon('ChevronRight', 17)}</button>
      </div>`
      : ''

  function group(r, i) {
    const prediction = r.week == null ? '样本不足' : tons(r.week)
    const description = esc(`${r.company}，${r.site}，待安排 ${tons(r.qty)}，下周预测 ${prediction}`)
    return `<button type="button" class="demand-site" aria-pressed="${i === 0}"
      aria-label="${description}" title="${description}" ${event((e) => select(e, i))}>
      <span class="demand-pair" aria-hidden="true">
        ${bar(r.qty, ceiling, 'pending')}
        ${bar(r.week, ceiling, 'projected')}
      </span>
      <span class="demand-site-label">${esc(r.site)}</span>
      <span class="demand-company">${esc(r.company)}</span>
    </button>`
  }

  return `<section class="demand-view" aria-label="各点位收运需求对比">
    <div class="demand-plot">
      <div class="demand-legend">
        <div class="demand-series">
          <span class="demand-key">待安排</span>
          <span class="demand-key projected">下周预测</span>
          ${hasMissing ? '<span>— 样本不足</span>' : ''}
        </div>
        <span class="demand-unit">单位　吨</span>
        ${arrows}
      </div>
      <div class="demand-grid">
        <div class="demand-axis" aria-hidden="true">
          ${ticks.map((n) => `<span>${tickLabel.format(n)}</span>`).join('')}
        </div>
        <div class="demand-scroll">
          <div class="demand-groups" role="group" aria-label="选择点位查看测算摘要"
            style="--demand-count:${pageRows.length}">
            <div class="demand-lines" aria-hidden="true">${ticks.map(() => '<i></i>').join('')}</div>
            ${pageRows.map(group).join('')}
          </div>
        </div>
      </div>
    </div>
    <aside class="demand-summary" aria-live="polite" aria-atomic="true" aria-label="选中点位">
      ${summary(pageRows[0], frequency, actions)}
    </aside>
  </section>`
}
