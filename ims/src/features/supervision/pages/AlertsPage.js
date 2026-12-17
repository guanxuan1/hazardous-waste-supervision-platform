import { registerAlertButton } from '../alert-actions.js'
import { alertSummary, alertTable } from '../alert-table.js'

export default function AlertsPage(context) {
  const rows = context.data.alerts
  const list = alertTable(context, {
    title: context.titles.alerts,
    rows,
    actions: registerAlertButton(context),
  })
  return `<div class="stack">${alertSummary(rows)}${list}</div>`
}
