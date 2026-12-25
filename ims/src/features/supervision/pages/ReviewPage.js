import { riskOrder } from '../risk-overview.js'
import { registerAlertButton } from '../alert-actions.js'
import { alertSummary, alertTable } from '../alert-table.js'

export default function ReviewPage(context) {
  const rows = [...context.data.alerts].sort(
    (a, b) => Number(b.status === '复核中') - Number(a.status === '复核中') || riskOrder(a, b),
  )
  const head = alertSummary(rows)
  const list = alertTable(context, {
    title: context.titles.review,
    rows,
    actions: registerAlertButton(context),
  })
  return `<div class="stack lg-work">${head}<div class="hint">AI提示，仅供复核。退回、办结及移送登记均须记录复核依据和结论。企业可在工单内补充说明，办结或登记移送后可申诉。</div>${list}</div>`
}
