import { esc, event, icon } from './controls.js'
import './metrics.css'

// A legacy operation page produces one HTML string synchronously. Keep its metric definitions
// local to that render, including when another view is mounted or a render throws.
let frame
export function renderWithMetrics(context, render) {
  const previous = frame
  frame = { context }
  try {
    return render(context)
  } finally {
    frame = previous
  }
}

function pathFor(c) {
  // A scope such as a particular company is kept when drilling into one of its totals.
  const preset = [
    'focus',
    'queued',
    'gap',
    'reviewing',
    'open',
    'incoming',
    'available',
    'processed',
    'linked',
  ]
  return c.page + (c.pageId && !preset.includes(c.pageId) ? '/' + c.pageId : '')
}

export function metricURL(page, name, group = '') {
  const params = new URLSearchParams({ metric: name })
  if (group) params.set('group', group)
  return page + '?' + params
}

// Each target is a registered route, a click action, or a scope on the following table.
export function kpis(items, targets) {
  const current = frame.context
  const page = pathFor(current)
  return (
    '<div class="kpis">' +
    items
      .map(([name, value, unit = '', glyph = 'Activity', note], i) => {
        const target = targets[i]
        const body = `<span class="klabel">${icon(glyph)}${esc(name)}${icon('ArrowUpRight', 16)}</span>
      <strong>${esc(value)}</strong> ${esc(unit)}${note ? '<small>' + esc(note) + '</small>' : ''}`
        if (typeof target === 'function')
          return `<button type="button" class="kpi metric" ${event(target)}>${body}</button>`
        const local = typeof target !== 'string'
        const active = local && current.metric === name
        if (active) frame.selection = { ...target, page, name, value, unit, groupValue: current.group }
        const href = local ? metricURL(page, name) : target
        return `<a class="kpi metric" href="#${esc(href)}"${active ? ' aria-current="true"' : ''}>${body}</a>`
      })
      .join('') +
    '</div>'
  )
}

export function takeMetric(rows) {
  if (!frame?.selection) return null
  const scope = frame.selection
  frame.selection = null
  const { page, name, value, unit, group, groupValue, match, filter } = scope
  const groups = new Map()
  if (group)
    for (const row of rows) {
      const key = String(row[group] || '未登记')
      groups.set(key, (groups.get(key) ?? 0) + 1)
    }
  const links = Array.from(
    groups,
    ([key, n]) =>
      `<a href="#${esc(metricURL(page, name, key === groupValue ? '' : key))}" ${key === groupValue ? 'aria-current="true"' : ''}>${esc(key)} <b>${n}</b></a>`,
  ).join('')
  const source = rows.filter((row) => {
    if (match && !match(row)) return false
    if (filter && !Object.entries(filter).every(([key, val]) => row[key] === val)) return false
    return !group || !groupValue || String(row[group] || '未登记') === groupValue
  })
  const html = `<section class="metric-scope" tabindex="-1" aria-label="${esc(name)}明细">
    <div><h2>${esc(name)}明细 <span>${esc(value)} ${esc(unit)}</span></h2>
    <a class="metric-clear" href="#${esc(page)}">${icon('X', 15)} 清除筛选</a></div>
    ${links ? '<nav aria-label="分组筛选">' + links + '</nav>' : ''}
  </section>`
  return { html, rows: source, page, filter: group && groupValue ? { [group]: groupValue } : filter }
}
