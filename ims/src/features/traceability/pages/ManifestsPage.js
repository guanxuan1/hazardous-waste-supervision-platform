import { ghost } from '../../shared/record-controls.js'
import { canLinkManifest, linkManifest } from '../batch-actions.js'
import { batchScope, batchSummary, batchTable, manifestColumn, trackingLink } from '../batch-table.js'

export default function ManifestsPage(context) {
  const scope = batchScope(context)
  const head = batchSummary(scope.rows)
  const list = batchTable(context, scope, {
    title: context.titles.manifests,
    reference: manifestColumn,
    actions: (batch) =>
      canLinkManifest(context) ? ghost('关联', () => linkManifest(batch, context)) : trackingLink(batch),
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
