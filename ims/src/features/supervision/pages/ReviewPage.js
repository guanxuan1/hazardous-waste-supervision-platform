import { registerAlertButton } from '../alert-actions.js'
import { alertSummary, alertTable } from '../alert-table.js'

export default function ReviewPage(context) {
  const rows = [...context.data.alerts].sort(
    (a, b) => Number(b.status === '复核中') - Number(a.status === '复核中'),
  )
  const list = alertTable(context, {
    title: context.titles.review,
    rows,
    actions: registerAlertButton(context),
  })
  return `<div class="stack">${alertSummary(rows)}${list}</div>`
}
