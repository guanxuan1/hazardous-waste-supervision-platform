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
