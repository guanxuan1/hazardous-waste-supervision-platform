import { batchOps } from '../batch-actions.js'
import { batchScope, batchSummary, batchTable } from '../batch-table.js'

export default function ApprovalPage(context) {
  const scope = batchScope(context, (a, b) => Number(b.status === '待审批') - Number(a.status === '待审批'))
  const head = batchSummary(scope.rows)
  const list = batchTable(context, scope, {
    title: context.titles.approval,
    reference: ['申报日期', 'date'],
    actions: batchOps,
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
