import { batchOps } from '../batch-actions.js'
import { batchScope, batchSummary, batchTable } from '../batch-table.js'

export default function ApprovalPage(context) {
  const pending = row => ['待定性暂存/核查', '待审批'].includes(row.status)
  const scope = batchScope(context, (a, b) => Number(pending(b)) - Number(pending(a)))
  const head = batchSummary(scope.rows)
  const list = batchTable(context, scope, {
    title: context.titles.approval,
    reference: ['申报日期', 'date'],
    actions: batchOps,
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
