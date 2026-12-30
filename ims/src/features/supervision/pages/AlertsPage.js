import { transportPanel } from '../../shared/water/transport.js'
import { riskOrder } from '../risk-overview.js'
import { registerAlertButton } from '../alert-actions.js'
import { alertSummary, alertTable } from '../alert-table.js'

export default function AlertsPage(context) {
  const rows = [...context.data.alerts].sort(riskOrder)
  const head = alertSummary(rows)
  const list = alertTable(context, {
    title: context.titles.alerts,
    rows,
    actions: registerAlertButton(context),
  })
  return `<div class="stack lg-work">${head}${transportPanel(context)}${list}</div>`
}
