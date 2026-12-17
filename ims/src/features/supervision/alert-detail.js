import { esc, kv, modal, tag } from '../../components/operations/ui.js'
import { ghost, listHistory } from '../shared/record-controls.js'
import { attachments, quantities } from '../traceability/batch-evidence.js'
import { reviewActions } from './alert-actions.js'

export function alertDetail(r, c) {
  const b = c.data.batches.find((b) => b.id === r.batch)
  modal(
    '工单核查　' + r.id,
    `<div class="bar"><h3>${esc(r.type)}　${tag(r.level)}</h3>${tag(r.status)}</div>
 ${kv([
   ['关联单位', r.company],
   ['辖区', r.zone],
   ['核查人', r.owner],
   ['关联批次', r.batch],
 ])}<p>${esc(r.reason)}</p>
 ${b ? quantities(b) + `<div class="bar">处置回执　${esc(b.receipt || '尚未登记')}${ghost('查看原始记录', () => c.detail(b.id))}</div>` + attachments(b) : ''}
 ${listHistory(r.events)}
 <div class="flex end">${reviewActions(r, c)}</div>`,
  )
}
