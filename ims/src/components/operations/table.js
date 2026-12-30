import { $, clean, esc, btn, icon } from './controls.js'
import { takeMetric } from './metrics.js'
import { csv } from './download.js'

// Each mounted page owns its table state. DOM ids are unique even when a page
// is re-rendered before the previous table's setup microtask runs.
let sequence = 0
let frame
export function renderWithTables(views, render) {
  const previous = frame
  frame = { views, index: 0 }
  try {
    return render()
  } finally {
    frame = previous
  }
}
function tableState(title, filters, metric) {
  const slot = frame ? frame.index++ : 0
  const saved = frame?.views.get(slot)
  if (saved?.title === title) return saved
  const cache = { title, p: 1, q: '', filter: {} }
  if (!metric) for (const [key, , spec] of filters) if (spec?.initial) cache.filter[key] = spec.initial
  frame?.views.set(slot, cache)
  return cache
}
export function table({
  rows,
  columns,
  search = '输入关键词',
  filters = [],
  actions = '',
  title = '记录列表',
  showTitle = true,
  size = 10,
  visual,
  bindFilters,
}) {
  // Preserve specialised views (archive carousel, risk board). Ordinary business records
  // always open as rows, including when a previous session had selected the card grid.
  if (visual?.presentation === 'record' && !visual.carousel) visual = undefined
  const id = 'list-' + ++sequence
  const metric = takeMetric(rows)
  if (metric) rows = metric.rows
  const cache = tableState(title, filters, metric)
  // A newly focused record is promoted to the start of its result set.
  if (visual?.focus && cache.focus !== visual.focus) {
    cache.p = 1
    cache.focus = visual.focus
  }
  // Every presentation reads the same filtered records and exports the same columns.
  const graphic = () => visual && cache.mode !== 'table'
  const pageSize = () => {
    if (!graphic()) return size
    return cache.mode === 'carousel' ? visual.carouselSize : (visual.size ?? size)
  }
  if (visual && cache.mode === undefined) {
    let mode
    try {
      mode = sessionStorage.getItem(visual.key)
    } catch {
      /* Storage may be disabled. */
    }
    const preferCarousel = !mode && !visual.focus && !matchMedia('(prefers-reduced-motion: reduce)').matches
    cache.mode = mode === 'table' || visual.carousel ? 'table' : 'graphic'
    if (visual.carousel && (mode === 'carousel' || preferCarousel)) cache.mode = 'carousel'
  }
  const variant = visual
    ? `<div class="view-switch" role="group" aria-label="展示方式">
    ${visual.carousel ? `<button type="button" aria-pressed="${cache.mode === 'carousel'}" data-view="carousel">${icon('ScanLine', 15)}环览</button>` : ''}
    ${visual.carousel ? '' : `<button type="button" aria-pressed="${cache.mode === 'graphic'}" data-view="graphic">${icon(visual.icon || 'Layers', 15)}${esc(visual.label)}</button>`}
    <button type="button" aria-pressed="${cache.mode === 'table'}" data-view="table"><svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="2" width="15" height="14" rx="2"/><path d="M2 7h14M2 11.5h14M7 7v9"/></svg>表格</button>
  </div>`
    : ''
  const controls = filters
    .map(([k, h, spec]) => {
      const locked = metric?.filter?.[k]
      if (locked)
        return `<select aria-label="${esc(h)}" data-filter="${k}" disabled><option selected>${esc(locked)}</option></select>`
      const vals = spec?.values ?? [...new Set(rows.map((r) => r[k]).filter(Boolean))]
      if (!vals.some((v) => String(v) === cache.filter[k])) delete cache.filter[k]
      if (!bindFilters && !cache.filter[k] && !spec && vals.length < 2 && rows.every(r => r[k] === rows[0][k])) return ''
      return `<select aria-label="${esc(h)}" data-filter="${k}"><option value="">${esc(h)}</option>${vals.map((v) => `<option ${String(v) === cache.filter[k] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`
    }).filter(Boolean)
  const options = controls.length <= 2 ? controls.join('') :
    controls[0] + `<details class="more-filters"><summary>更多筛选 <span></span>${icon('ChevronDown', 14)}</summary>
      <div>${controls.slice(1).join('')}</div></details>`
  const matchers = new Map(filters.map(([key, , spec]) => [key, spec?.match]))
  function filtered(except) {
    const q = cache.q.toLowerCase().trim()
    return rows.filter(
      (r) =>
        Object.entries(cache.filter).every(
          ([k, v]) => k === except || !v || (matchers.get(k) ? matchers.get(k)(r, v) : String(r[k]) === v),
        ) &&
        (!q || JSON.stringify(r).toLowerCase().includes(q)),
    )
  }
  function contents() {
    const limit = pageSize()
    const list = filtered(),
      count = Math.max(1, Math.ceil(list.length / limit))
    cache.p = Math.min(cache.p, count)
    const part = list.slice((cache.p - 1) * limit, cache.p * limit)
    const pager = count === 1 ? [] : [...new Set([1, cache.p - 1, cache.p, cache.p + 1, count])]
      .filter((i) => i > 0 && i <= count)
      .sort((a, b) => a - b)
    const display = graphic()
      ? part.length
        ? cache.mode === 'carousel'
          ? visual.carousel(part, list)
          : visual.render(part, list)
        : '<div class="empty">未找到符合条件的记录</div>'
      : `<div class="scroll"><table><thead><tr>${columns.map(([t]) => '<th>' + esc(t) + '</th>').join('')}</tr></thead><tbody>${part.map((r) => '<tr>' + columns.map(([header, k]) => '<td data-label="' + esc(header) + '">' + (typeof k === 'function' ? (k(r) ?? '') : esc(r[k] ?? '—')) + '</td>').join('') + '</tr>').join('')}</tbody></table>${!list.length ? '<div class="empty">未找到符合条件的记录</div>' : ''}</div>`
    return `${display}<div class="pager bar"><small>共 ${list.length} 条</small><div class="flex">${pager
      .map(
        (n, i) =>
          (i && pager[i - 1] < n - 1 ? '…' : '') +
          btn(
            n,
            () => {
              cache.p = n
              const section = update()
              if (graphic() && section) {
                if (section.getBoundingClientRect().top < 0) section.scrollIntoView({ block: 'start' })
                $('button[aria-current="page"]', section)?.focus({ preventScroll: true })
              }
            },
            n === cache.p ? 'primary compact' : 'compact',
          ),
      )
      .join('')}</div></div>`
  }
  function syncReset(section) {
    const reset = $('.reset-filters', section)
    reset.style.display = cache.q || Object.values(cache.filter).some(Boolean) ? '' : 'none'
  }
  let syncFilters
  function update() {
    const section = document.getElementById(id)
    if (!section) return
    syncReset(section)
    const node = $('.results', section)
    node.innerHTML = contents()
    section.toggleAttribute('data-graphic', !!(graphic() && node.querySelector('.lg-visual')))
    $('.pager .primary', node)?.setAttribute('aria-current', 'page')
    clean(node)
    syncFilters?.(cache.filter, filtered)
    return section
  }
  function download() {
    const cleanText = (s) => {
      const el = document.createElement('template')
      el.innerHTML = s
      return el.content.textContent.trim()
    }
    const use = columns.filter(([n, , opts]) => n !== '操作' && opts?.export !== false)
    csv(title, [
      use.map(([t]) => t),
      ...filtered().map((r) => use.map(([, k]) => (typeof k === 'function' ? cleanText(k(r)) : r[k]))),
    ])
  }
  queueMicrotask(() => {
    const node = document.getElementById(id)
    if (!node) return
    $('.pager .primary', node)?.setAttribute('aria-current', 'page')
    syncReset(node)
    if (visual) {
      const buttons = node.querySelectorAll('[data-view]')
      for (const button of buttons)
        button.onclick = () => {
          const mode = button.dataset.view
          if (button.getAttribute('aria-pressed') === 'true') return
          const offset = (cache.p - 1) * pageSize()
          cache.mode = mode
          cache.p = Math.floor(offset / pageSize()) + 1
          try {
            sessionStorage.setItem(visual.key, mode)
          } catch {
            /* Keep the in-memory setting. */
          }
          buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
          update()
        }
    }
    $('input[type=search]', node).oninput = (e) => {
      cache.q = e.target.value
      cache.p = 1
      update()
    }
    const selects = node.querySelectorAll('[data-filter]:not(:disabled)')
    const advanced = $('.more-filters', node)
    function countFilters() {
      if (!advanced) return
      const count = [...advanced.querySelectorAll('select')].filter(el => el.value).length
      $('summary span', advanced).textContent = count ? String(count) : ''
    }
    countFilters()
    if (advanced) {
      advanced.onkeydown = event => {
        if (event.key === 'Escape') {
          advanced.open = false
          $('summary', advanced).focus()
        }
      }
      advanced.onfocusout = event => {
        if (!advanced.contains(event.relatedTarget)) advanced.open = false
      }
    }
    function applyFilters(patch) {
      for (const select of selects) {
        const key = select.dataset.filter
        if (!(key in patch)) continue
        select.value = patch[key]
        cache.filter[key] = select.value
      }
      cache.p = 1
      countFilters()
      update()
    }
    for (const select of selects)
      select.onchange = () => applyFilters({ [select.dataset.filter]: select.value })
    // Page-specific charts may share the controls without recreating the table or its export state.
    syncFilters = bindFilters?.(node, applyFilters)
    syncFilters?.(cache.filter, filtered)
  })
  const heading = showTitle ? '<h2>' + esc(title) + '</h2>' : ''
  return `${metric?.html ?? ''}<section class="panel gridcard${visual ? ' has-visual' : ''}" id="${id}" aria-label="${esc(title)}" ${graphic() && filtered().length ? 'data-graphic' : ''}><div class="bar">${visual ? '<div class="view-heading">' + heading + variant + '</div>' : heading}<div class="flex">${btn(icon('Download', 16) + '导出', download)}${actions}</div></div>
 <div class="flex filters"><label class="lookup">${icon('Search', 16)}<input type="search" aria-label="${esc(search)}" placeholder="${esc(search)}" value="${esc(cache.q)}"></label>${options}${btn(
   '重置',
   () => {
     cache.q = ''
     cache.p = 1
     cache.filter = {}
     document
       .getElementById(id)
       ?.querySelectorAll('.filters input,.filters select:not(:disabled)')
       .forEach((el) => (el.value = ''))
     const count = document.querySelector('#' + id + ' .more-filters summary span')
     if (count) count.textContent = ''
     update()
   },
   'ghost reset-filters',
 )}</div>
 <div class="results">${contents()}</div></section>`
}
