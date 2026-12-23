import { esc, fmt, icon } from '../../components/operations/ui.js'
import './batch-picker.css'

const groups = [
  ['all', '全部'],
  ['gap', '计量偏差'],
  ['waiting', '待签收'],
  ['ai', 'AI 线索'],
  ['open', '有未结工单'],
]

function pickerRows(model, current) {
  const open = new Map()
  for (const ticket of model.alerts) {
    if (ticket.batch && ticket.status !== '已办结' && !open.has(ticket.batch))
      open.set(ticket.batch, ticket.status)
  }
  // Start with the current record, then use the same priority as the verification flow.
  return [current, ...model.ordered.filter((b) => b.id !== current.id)].map((b) => {
    const filters = {
      all: true,
      gap: b.flag === '交接签收偏差',
      waiting: b.handover != null && b.received == null,
      ai: b.flag === '申报量异常线索',
      open: open.has(b.id),
    }
    const search = [b.id, b.company, b.code, b.waste, b.site, b.zone].join(' ').toLowerCase()
    const labels = []
    if (filters.gap) labels.push(['warn', '计量偏差'])
    if (filters.waiting) labels.push(['info', '待签收'])
    if (filters.ai) labels.push(['warn', 'AI 线索'])
    if (filters.open) labels.push(['info', open.get(b.id)])
    if (!labels.length) labels.push(['plain', b.flag === '样本不足' ? '样本不足' : b.status])
    return { batch: b, filters, search, labels }
  })
}

function option({ batch: b, labels }, selected, index) {
  return `<button type="button" class="vf-option" data-batch="${esc(b.id)}" aria-current="${selected}" tabindex="${index === 0 ? 0 : -1}">
    <span class="vf-ref"><b>${esc(b.id)}</b><small>${esc(b.date)}</small></span>
    <span class="vf-company"><strong>${esc(b.company)}</strong><small>${esc(b.code)} · ${esc(b.waste)}</small></span>
    <span class="vf-quantity">${fmt(b.amount)} 吨</span>
    <span class="vf-flags">${labels.map(([tone, text]) => `<span data-color="${tone}">${esc(text)}</span>`).join('')}</span>
    <span class="vf-pick-action">${selected ? icon('CheckCheck', 16) + '当前' : '选择' + icon('ChevronRight', 15)}</span>
  </button>`
}

export function chooseBatch(c, model, current, onChoose) {
  if (!current) return
  const items = pickerRows(model, current)
  const zones = [...new Set(model.ordered.map((b) => b.zone).filter(Boolean))]
  c.modal(
    '切换批次',
    `<div class="vf-picker">
    <div class="vf-tools">
      <label>${icon('Search', 18)}<input type="search" class="vf-search" aria-label="搜索批次、企业、产废点或废物" placeholder="批次、企业、废物" autocomplete="off"></label>
      <select aria-label="筛选辖区"><option value="">全部辖区</option>${zones.map((z) => `<option>${esc(z)}</option>`).join('')}</select>
    </div>
    <div class="vf-groups" role="group" aria-label="按校验或工单状态筛选">
      ${groups.map(([key, label]) => `<button type="button" data-group="${key}">${label} <b></b></button>`).join('')}
    </div>
    <div class="vf-headers" aria-hidden="true">
      <span>批次编号 / 申报日期</span><span>企业 / 废物</span><span>申报量</span><span>校验与办理状态</span><span></span>
    </div>
    <div class="vf-options" role="group" aria-label="可选批次"></div>
    <div class="vf-pick-footer"><span role="status"></span><button type="button" class="vf-reset">重置筛选</button></div>
  </div>`,
  )
  const root = document.querySelector('#dialog .vf-picker')
  const search = root.querySelector('.vf-search')
  const zone = root.querySelector('select')
  const options = root.querySelector('.vf-options')
  const buttons = root.querySelectorAll('[data-group]')
  let group = 'all'
  let matches = []

  function render() {
    const terms = search.value.trim().toLowerCase().split(/\s+/)
    const pool = items.filter(
      (item) =>
        (!zone.value || item.batch.zone === zone.value) && terms.every((term) => item.search.includes(term)),
    )
    for (const button of buttons) {
      const key = button.dataset.group
      button.setAttribute('aria-pressed', String(key === group))
      button.querySelector('b').textContent = pool.filter((item) => item.filters[key]).length + ' 批'
    }
    matches = pool.filter((item) => item.filters[group])
    options.innerHTML =
      matches.map((item, i) => option(item, item.batch.id === current.id, i)).join('') ||
      '<p class="vf-empty">没有匹配的批次，请更换关键词或重置筛选。</p>'
    options.scrollTop = 0
    root.querySelector('[role="status"]').textContent = '共 ' + matches.length + ' 批'
  }
  function select(batch) {
    if (!batch) return
    c.close()
    onChoose(batch.id)
  }
  root.onclick = (e) => {
    const target = e.target.closest('button')
    if (!target) return
    if (target.dataset.batch) select(matches.find((item) => item.batch.id === target.dataset.batch)?.batch)
    else if (target.dataset.group) {
      group = target.dataset.group
      render()
    } else if (target.matches('.vf-reset')) {
      search.value = ''
      zone.value = ''
      group = 'all'
      render()
      search.focus()
    }
  }
  search.oninput = render
  zone.onchange = render
  root.onkeydown = (e) => {
    if (e.isComposing || !matches.length) return
    const row = e.target.closest('.vf-option')
    if (e.target === search && e.key === 'Enter' && matches.length === 1) {
      e.preventDefault()
      select(matches[0].batch)
      return
    }
    if (!row && !(e.target === search && e.key === 'ArrowDown')) return
    const next = {
      ArrowDown: row ? row.nextElementSibling : options.firstElementChild,
      ArrowUp: row?.previousElementSibling,
      Home: options.firstElementChild,
      End: options.lastElementChild,
    }[e.key]
    if (!next) return
    e.preventDefault()
    options.querySelector('[tabindex="0"]').tabIndex = -1
    next.tabIndex = 0
    next.focus()
  }
  render()
  if (matchMedia('(pointer:fine)').matches) search.focus()
}
