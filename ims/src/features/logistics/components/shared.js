import { esc, fmt, icon, link } from '../../../components/operations/ui.js'

export function workArea(...sections) {
  return `<div class="stack lg-work">${sections.join('')}</div>`
}

export const tons = (n) => (n == null ? '—' : fmt(n) + ' 吨')
export const links = (...items) => `<div class="lg-acts">${items.join('')}</div>`
export const jump = (text, page, id = '', style = 'ghost compact') =>
  link(text, page + (id ? '/' + encodeURIComponent(id) : ''), style)
export const tiny = (head, copy) => `<span class="lg-caption">${esc(head)}<b>${esc(copy ?? '—')}</b></span>`
export const info = (msg) => `<div class="lg-info">${icon('Info', 17)}<span>${esc(msg)}</span></div>`
