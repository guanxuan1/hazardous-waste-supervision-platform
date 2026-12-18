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
// Identity is supplied by the session, never posted as a user-selectable approval field.
export const reviewer = (c, label = '审核人') => ({
  key: 'reviewer',
  label,
  value: c.actorName,
  displayOnly: true,
})

export const driverNames = (data) =>
  data.people.filter((r) => r.role === '驾驶员' && r.status === '正常').map((r) => r.name)

export const inspectorNames = (data) =>
  data.users.filter((r) => r.role === '核查员' && r.status === '启用').map((r) => r.name)

export const ghost = (txt, fn) => btn(txt, fn, 'ghost')

export const listHistory = (events) =>
  `<div class="timeline">${(events || []).map((e) => `<article><div class="bar"><strong>${esc(e.action)}</strong><small>${esc(e.time)}</small></div><p>${esc(e.role)} ${esc(e.account)}　${esc(e.note)}</p></article>`).join('')}</div>`
