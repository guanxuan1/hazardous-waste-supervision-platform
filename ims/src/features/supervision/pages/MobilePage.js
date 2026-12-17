import { btn, esc, kv, tag } from '../../../components/operations/ui.js'
import { canEdit, editRecord, showRecord } from '../../registry/record-actions.js'
import { checks } from '../../registry/resources/checks.js'

export default function MobilePage(context) {
  const editable = canEdit(checks, context)
  const cards = context.data.checks.map((row) => {
    const detail = btn('查看任务', () => showRecord(checks, row, context))
    const edit = editable ? btn('现场记录', () => editRecord(checks, row, context), 'ghost') : ''
    const info = kv([
      ['检查人员', row.owner],
      ['辖区', row.zone],
    ])
    return `<article class="panel stack"><div class="bar"><h3>${esc(row.name)}</h3>${tag(row.status)}</div><p>${esc(row.company)}</p>${info}<p class="muted">${esc(row.note)}</p><div class="flex">${detail}${edit}</div></article>`
  })
  return `<div class="stack"><div class="tiles">${cards.join('') || '<div class="empty">暂无检查任务</div>'}</div></div>`
}
