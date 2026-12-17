import { btn, esc, event, icon, tag } from '../../../components/operations/ui.js'
import { actionFor } from './BatchTable.js'
import { tons } from './shared.js'

const tones = {
  已批准: 'violet',
  待派车: 'amber',
  已派车: 'blue',
  在途: 'teal',
  已签收: 'violet',
  已处置: 'slate',
}
export const tone = (status) => tones[status] || 'slate'

export function cardHead(row, c) {
  return `<header class="batch-top">
   <button type="button" class="lg-id" ${event(() => c.detail(row.id))}>${esc(row.id)}</button>
   ${tag(row.status)}
 </header>
 <h3>${esc(row.company)}</h3>
 <div class="batch-sub">${esc(row.site)} · ${esc(row.waste)} · ${esc(row.code)}</div>`
}
export function cardFoot(row, c) {
  return `<footer class="batch-foot">
   <span>${icon('Truck', 16)} ${esc(row.plate || '未派车')} ${esc(row.driver || '')}</span>
   <div>${btn('详情', () => c.detail(row.id), 'ghost compact')}${actionFor(row, c)}</div>
 </footer>`
}
export const destination = (row) =>
  `<div class="batch-destination">${icon('MapPin', 15)}${esc(row.destination || '待选择接收单位')}</div>`
export const loadLabel = (row) => `<span>申报量 <b>${tons(row.amount)}</b></span>`

export function deck(rows, c, center) {
  return `<div class="batch-deck">${rows
    .map(
      (
        row,
      ) => `<article class="batch-card" data-tone="${tone(row.status)}" data-batch="${esc(row.id)}" ${row.id === c.pageId ? 'aria-current="true"' : ''}>
  ${cardHead(row, c)}${center(row)}${destination(row)}${cardFoot(row, c)}
 </article>`,
    )
    .join('')}</div>`
}
