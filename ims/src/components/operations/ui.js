import paths from '../icons/paths.json'
export const $ = (s, root = document) => root.querySelector(s)
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const icon = (name, size = 18) =>
  `<svg class="glyph" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(
    paths[name] || paths.Circle
  )
    .map(
      ([k, v]) =>
        '<' +
        k +
        ' ' +
        Object.entries(v)
          .map(([n, x]) => n + '="' + x + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
const callbacks = new Map()
let seq = 0
export function event(fn) {
  callbacks.set(++seq, fn)
  return `data-event="${seq}"`
}
export function clean() {
  const live = new Set(Array.from(document.querySelectorAll('[data-event]'), (n) => +n.dataset.event))
  for (const id of callbacks.keys()) if (!live.has(id)) callbacks.delete(id)
}
export const btn = (label, fn, style = '') =>
  `<button type="button" class="btn ${style}" ${event(fn)}>${label}</button>`
export const ib = (name, title, fn) =>
  `<button type="button" class="ib" title="${esc(title)}" aria-label="${esc(title)}" ${event(fn)}>${icon(name, 20)}</button>`
export const link = (label, href, style = 'ghost') =>
  `<a class="btn ${style}" href="#${esc(href)}">${label}</a>`
export const toneFor = (text) =>
  /已退回|异常|高风险|离线|超限|逾期|停用|失败|已过期|禁用/.test(text)
    ? 'red'
    : /待|中风险|不足|预警|临期/.test(text)
      ? 'amber'
      : /在途|复核中|进行中|已派|低风险|核查中/.test(text)
        ? 'blue'
        : ''
export const tag = (text) => {
  return `<span class="tag ${toneFor(text)}">${esc(text || '—')}</span>`
}
export const fmt = (v, d = 2) =>
  v == null || v === ''
    ? '—'
    : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: Math.max(3, d) })
export const sum = (xs, k) => xs.reduce((a, x) => a + (+x[k] || 0), 0)
export const delta = (b) =>
  b.handover == null || b.received == null ? null : +(b.handover - b.received).toFixed(3)
export const pct = (b) =>
  delta(b) == null || !+b.handover ? '无法校验' : ((Math.abs(delta(b)) / +b.handover) * 100).toFixed(2) + '%'
export const kv = (items) =>
  `<div class="kv">${items.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v == null || v === '' ? '—' : v)}</b></div>`).join('')}</div>`
export const kpis = (items) =>
  `<div class="kpis">${items.map(([k, n, u = '', ico = 'Activity', foot = '']) => `<div class="kpi"><div class="klabel">${icon(ico)}${esc(k)}</div><strong>${esc(n)}</strong> ${esc(u)}${foot ? '<small>' + esc(foot) + '</small>' : ''}</div>`).join('')}</div>`
export function toast(msg) {
  const node = document.createElement('div')
  node.textContent = msg
  $('.toasts').replaceChildren(node)
  setTimeout(() => node.remove(), 3600)
}
const dialog = $('#dialog')
export function close() {
  if (dialog.open) dialog.close()
  dialog.innerHTML = ''
  clean()
}
export function modal(title, html) {
  dialog.innerHTML = `<div class="modalTop bar"><h2 id="modal-title">${esc(title)}</h2>${ib('X', '关闭', close)}</div><div class="modalBody stack">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  clean()
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
})
dialog.addEventListener('click', (e) => {
  if (
    e.target === dialog &&
    (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > dialog.clientWidth || e.offsetY > dialog.clientHeight)
  )
    close()
})
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-event]')
  if (!button || button.dataset.busy) return
  const fn = callbacks.get(+button.dataset.event)
  if (!fn) return
  button.dataset.busy = '1'
  try {
    await fn(e)
  } catch (error) {
    toast(error.message || '暂时无法完成操作')
  } finally {
    delete button.dataset.busy
  }
})
export function form(title, fields, callback, submitText = '确认') {
  function field({
    key,
    label,
    type = 'text',
    options = [],
    value = '',
    required = false,
    placeholder = '',
    ...rest
  }) {
    const attrs = `name="${esc(key)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}" ${[
      'min',
      'max',
      'step',
      'maxlength',
      'pattern',
      'accept',
    ]
      .filter((a) => rest[a] != null)
      .map((a) => a + '="' + esc(rest[a]) + '"')
      .join(' ')} ${type === 'number' && rest.step == null ? 'step="any"' : ''}`
    const control =
      type === 'select'
        ? `<select ${attrs}>${!required || !value ? '<option value="">请选择</option>' : ''}${options
            .map((o) => {
              const id = typeof o === 'object' ? o.value : o
              return `<option value="${esc(id)}" ${String(id) === String(value) ? 'selected' : ''}>${esc(o?.label ?? id)}</option>`
            })
            .join('')}</select>`
        : type === 'textarea'
          ? `<textarea ${attrs} rows="3">${esc(value)}</textarea>`
          : `<input type="${esc(type)}" ${attrs} value="${esc(value)}">`
    return `<label class="field ${type === 'textarea' || rest.full || fields.length === 1 ? 'wide' : ''}"><span>${esc(label)}${required ? '<em> *</em>' : ''}</span>${control}${rest.hint ? '<small>' + esc(rest.hint) + '</small>' : ''}</label>`
  }
  modal(
    title,
    `<form id="editor"><div class="formFields">${fields.map(field).join('')}</div><div class="errorText" role="alert"></div><div class="flex end">${btn('取消', close)}<button type="submit" class="btn primary">${esc(submitText)}</button></div></form>`,
  )
  const f = $('#editor')
  f.onsubmit = async (e) => {
    e.preventDefault()
    const submit = $('[type=submit]', f)
    submit.disabled = true
    try {
      const values = {}
      for (const [k, v] of new FormData(f)) {
        const ctrl = f.elements.namedItem(k)
        values[k] = ctrl.type === 'number' && v !== '' ? Number(v) : typeof v === 'string' ? v.trim() : v
        if (ctrl.required && values[k] === '') throw Error('请填写必填项目')
      }
      if ((await callback(values)) !== false && f.isConnected) close()
    } catch (error) {
      $('.errorText', f).textContent = error.message
    } finally {
      submit.disabled = false
    }
  }
  f.querySelector('input,textarea,select')?.focus({ preventScroll: true })
  return f
}
export function saveBlob(name, data, type = 'text/plain;charset=utf-8') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function csv(title, rows) {
  const encode = (x) =>
    '"' +
    String(x ?? '')
      .replace(/^\s*[+=@-]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  saveBlob(
    title + '.csv',
    '\ufeff' + rows.map((row) => row.map(encode).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
const views = new Map()
let index = 0
export function resetTables(clear = false) {
  index = 0
  if (clear) views.clear()
}
export function table({
  rows,
  columns,
  search = '输入关键词',
  filters = [],
  actions = '',
  title = '记录列表',
  size = 10,
}) {
  const id = 'list-' + ++index
  const cache = views.get(id) ?? { p: 1, q: '', filter: {} }
  views.set(id, cache)
  const options = filters
    .map(([k, h]) => {
      const vals = [...new Set(rows.map((r) => r[k]).filter(Boolean))]
      if (!vals.some((v) => String(v) === cache.filter[k])) delete cache.filter[k]
      return `<select aria-label="${esc(h)}" data-filter="${k}"><option value="">${esc(h)}</option>${vals.map((v) => `<option ${String(v) === cache.filter[k] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`
    })
    .join('')
  function filtered() {
    const q = cache.q.toLowerCase().trim()
    return rows.filter(
      (r) =>
        Object.entries(cache.filter).every(([k, v]) => !v || String(r[k]) === v) &&
        (!q || JSON.stringify(r).toLowerCase().includes(q)),
    )
  }
  function contents() {
    const list = filtered(),
      count = Math.max(1, Math.ceil(list.length / size))
    cache.p = Math.min(cache.p, count)
    const part = list.slice((cache.p - 1) * size, cache.p * size)
    const pager = [...new Set([1, cache.p - 1, cache.p, cache.p + 1, count])]
      .filter((i) => i > 0 && i <= count)
      .sort((a, b) => a - b)
    return `<div class="scroll"><table><thead><tr>${columns.map(([t]) => '<th>' + esc(t) + '</th>').join('')}</tr></thead><tbody>${part.map((r) => '<tr>' + columns.map(([header, k]) => '<td data-label="' + esc(header) + '">' + (typeof k === 'function' ? (k(r) ?? '') : esc(r[k] ?? '—')) + '</td>').join('') + '</tr>').join('')}</tbody></table>${!list.length ? '<div class="empty">未找到符合条件的记录</div>' : ''}</div>
   <div class="pager bar"><small>共 ${list.length} 条</small><div class="flex">${pager
     .map(
       (n, i) =>
         (i && pager[i - 1] < n - 1 ? '…' : '') +
         btn(
           n,
           () => {
             cache.p = n
             update()
           },
           n === cache.p ? 'primary compact' : 'compact',
         ),
     )
     .join('')}</div></div>`
  }
  function update() {
    const node = $('#' + id + ' .results')
    if (node) node.innerHTML = contents()
    clean()
  }
  function download() {
    const cleanText = (s) => {
      const el = document.createElement('template')
      el.innerHTML = s
      return el.content.textContent.trim()
    }
    const use = columns.filter(([n]) => n !== '操作')
    csv(title, [
      use.map(([t]) => t),
      ...filtered().map((r) => use.map(([, k]) => (typeof k === 'function' ? cleanText(k(r)) : r[k]))),
    ])
    clean()
  }
  queueMicrotask(() => {
    const node = $('#' + id)
    if (!node) return
    $('input[type=search]', node).oninput = (e) => {
      cache.q = e.target.value
      cache.p = 1
      update()
    }
    node.querySelectorAll('[data-filter]').forEach(
      (s) =>
        (s.onchange = () => {
          cache.filter[s.dataset.filter] = s.value
          cache.p = 1
          update()
        }),
    )
  })
  return `<section class="panel gridcard" id="${id}"><div class="bar"><h2>${esc(title)}</h2><div class="flex">${btn(icon('Download', 16) + '导出', download)}${actions}</div></div>
 <div class="flex filters"><label class="lookup">${icon('Search', 16)}<input type="search" aria-label="${esc(search)}" placeholder="${esc(search)}" value="${esc(cache.q)}"></label>${options}${btn(
   '重置',
   () => {
     cache.q = ''
     cache.p = 1
     cache.filter = {}
     $('#' + id)
       .querySelectorAll('.filters input,.filters select')
       .forEach((el) => (el.value = ''))
     update()
   },
   'ghost',
 )}</div>
 <div class="results">${contents()}</div></section>`
}
