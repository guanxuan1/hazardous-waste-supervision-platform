import { btn, esc } from '../../components/operations/ui.js'

export const field = (key, label, type = 'text', value = '', more = {}) => ({
  key,
  label,
  type,
  value,
  required: true,
  ...more,
})
export const note = (text = '办理依据', v = '') => field('note', text, 'textarea', v)
export const ghost = (txt, fn) => btn(txt, fn, 'ghost')

export const listHistory = (events) =>
  `<div class="timeline">${(events || []).map((e) => `<article><div class="bar"><strong>${esc(e.action)}</strong><small>${esc(e.time)}</small></div><p>${esc(e.role)} ${esc(e.account)}　${esc(e.note)}</p></article>`).join('')}</div>`
