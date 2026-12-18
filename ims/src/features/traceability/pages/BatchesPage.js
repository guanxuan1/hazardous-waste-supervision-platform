import { batchOps } from '../batch-actions.js'
import { batchScope, batchSummary, batchTable, manifestColumn } from '../batch-table.js'

export default function BatchesPage(context) {
  const scope = batchScope(context)
  const head = batchSummary(scope.rows)
  const list = batchTable(context, scope, {
    title: context.titles.batches,
    reference: manifestColumn,
    actions: batchOps,
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
