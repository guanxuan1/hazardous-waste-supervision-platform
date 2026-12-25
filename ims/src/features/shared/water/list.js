import { btn, clean, csv, esc, icon } from '../../../components/operations/ui.js'
import { caption, fields, value } from './detail.js'
import { rowHTML } from './rows.js'

// Only the mounted OperationPage owns this state. No records or filter values
// are copied to browser storage or shared by another signed-in account.
const views = new WeakMap()
const pageSize = 10
let sequence = 0

function exportList(title, rows) {
  const keys = Object.keys(fields).filter((key) => rows.some((r) => value(r, key) !== ''))
  csv(title, [
    keys.map((key) => caption(key, rows[0]?.kind)),
    ...rows.map((row) => keys.map((key) => value(row, key))),
  ])
}

function choices(rows, [key, label], current) {
  const values = [...new Set(rows.map((r) => r[key]).filter(Boolean).map(String))]
  if (/day|year/i.test(key)) values.sort().reverse()
  return '<select aria-label="' + label + '" data-filter="' + key + '"><option value="">' + label + '</option>' +
    values.map((v) => '<option ' + (current === v ? 'selected ' : '') + 'value="' + esc(v) + '">' + esc(v) + '</option>').join('') +
    '</select>'
}

function mount(node, { c, title, rows, filters, profiles, manifest }) {
  const host = node.closest('.ww-desk').parentElement
  const key = [c.current?.id, c.role, c.viewKey, title].join('/')
  const previous = views.get(host)
  const state = previous?.key === key ? previous : { key, query: '', filters: {}, page: 1, expanded: false, mine: false }
  views.set(host, state)
  const search = node.querySelector('input[type=search]')
  const extra = node.querySelector('.ww-extra')
  const results = node.querySelector('.ww-results')
  const more = node.querySelector('.ww-more')
  const clear = node.querySelector('.ww-clear')
  const mine = node.querySelector('.ww-mine')
  const download = node.querySelector('.ww-export')
  const searchIndex = rows.map((r) => Object.keys(fields).map((k) => value(r, k)).join(' ').toLowerCase())
  const select = (spec) => choices(rows, spec, state.filters[spec[0]])
  search.value = state.query
  node.querySelector('.ww-filter').innerHTML = select(filters[0])
  extra.innerHTML = filters.slice(1).map(select).join('')
  const controls = [...node.querySelectorAll('[data-filter]')]
  const readFilters = () => Object.fromEntries(controls.filter((s) => s.value).map((s) => [s.dataset.filter, s.value]))
  state.filters = readFilters()
  if (!mine) state.mine = false

  function render() {
    const q = state.query.trim().toLowerCase()
    const active = Object.entries(state.filters)
    const secondary = active.filter(([k]) => k !== 'status').length
    const matches = rows.filter((r, i) =>
      (!state.mine || r.mine) && (!q || searchIndex[i].includes(q)) && active.every(([k, v]) => String(r[k]) === v))
    const pages = Math.max(1, Math.ceil(matches.length / pageSize))
    state.page = Math.max(1, Math.min(state.page, pages))
    const start = (state.page - 1) * pageSize
    const change = (delta) => {
      state.page += delta
      render()
      results.scrollIntoView({ block: 'nearest' })
      results.focus({ preventScroll: true })
    }
    const items = matches.slice(start, start + pageSize).map((r) => rowHTML(c, r, profiles.get(r.company), manifest))
    const pager = '<footer class="ww-pages"><span aria-live="polite">共 ' + matches.length + ' 条</span>' +
      (pages > 1 ? '<div>' + (state.page > 1 ? btn('上一页', () => change(-1), 'compact') : '') +
        '<span>' + state.page + ' / ' + pages + '</span>' + (state.page < pages ? btn('下一页', () => change(1), 'compact') : '') +
        '</div>' : '') + '</footer>'
    results.innerHTML = (items.length ? '<div role="list" aria-label="' + esc(title) + '">' + items.join('') + '</div>'
      : '<div class="ww-empty">未找到符合条件的单据，可重置筛选。</div>') + pager
    clean(results)
    clear.hidden = !state.query && !active.length && !state.mine
    more.querySelector('span').textContent = secondary ? ' (' + secondary + ')' : ''
    mine?.setAttribute('aria-pressed', String(state.mine))
    download.disabled = !matches.length
    download.onclick = () => exportList(title, matches)
  }
  const toggle = () => {
    extra.hidden = !state.expanded
    more.setAttribute('aria-expanded', String(state.expanded))
  }
  more.onclick = () => { state.expanded = !state.expanded; toggle() }
  const apply = () => {
    state.query = search.value
    state.filters = readFilters()
    state.page = 1
    render()
  }
  search.oninput = apply
  for (const control of controls) control.onchange = apply
  if (mine) mine.onclick = () => { state.mine = !state.mine; apply() }
  clear.onclick = () => {
    search.value = ''
    for (const control of controls) control.value = ''
    state.mine = false
    apply()
    search.focus()
  }
  toggle()
  render()
}

export function ledgerList(options) {
  const { rows, manifest } = options
  const id = 'ww-list-' + ++sequence
  const mine = rows.filter((r) => r.mine).length
  const placeholder = manifest ? '联单号、申请号、企业或回执' : '单号、企业、处理中心或日期'
  queueMicrotask(() => {
    const node = document.getElementById(id)
    if (node) mount(node, options)
  })
  return '<section id="' + id + '" class="ww-listing"><div class="ww-tools">' +
    '<label class="ww-search">' + icon('Search', 16) + '<input type="search" placeholder="' + placeholder +
    '" aria-label="搜索' + esc(options.title) + '"></label><div class="ww-filter"></div>' +
    (mine ? '<button type="button" class="ww-mine">待我办理 ' + mine + '</button>' : '') +
    '<button type="button" class="ww-more" aria-label="更多筛选" aria-controls="' + id + '-filters">更多筛选<span></span>' +
    icon('ChevronDown', 14) + '</button><button type="button" class="ww-clear" hidden>重置</button>' +
    options.help + '<button type="button" class="ww-export">' + icon('Download', 15) + '导出</button></div>' +
    '<div class="ww-extra" id="' + id + '-filters" hidden></div>' +
    '<div class="ww-grid ww-columns" aria-hidden="true"><span>' + (manifest ? '联单号' : '单据编号') +
    ' / 企业</span><span>业务明细</span><span>状态与进度</span><span>办理</span></div>' +
    '<div class="ww-results" tabindex="-1"></div></section>'
}
