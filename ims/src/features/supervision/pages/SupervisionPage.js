import { delta } from '../../../components/operations/ui.js'
import { workArea } from '../../logistics/components/shared.js'
import { ribbon } from '../../shared/record-cards.js'
import { alertTable } from '../alert-table.js'
import { registerAlertButton } from '../alert-actions.js'

export default function SupervisionPage(c) {
  const { alerts, checks, batches } = c.data
  const head = ribbon([
    ['alerts/open', 'ShieldAlert', '未办结工单', alerts.filter((r) => r.status !== '已办结').length, '单'],
    [
      'review/reviewing',
      'ClipboardCheck',
      '复核中',
      alerts.filter((r) => r.status === '复核中').length,
      '单',
    ],
    ['variance/gap', 'Scale', '计量偏差', batches.filter((r) => delta(r)).length, '批'],
    ['checks/queued', 'Shuffle', '待检查', checks.filter((r) => r.status === '待检查').length, '项'],
  ])
  const rows = [...alerts].sort((a, b) => Number(a.status === '已办结') - Number(b.status === '已办结'))
  return workArea(
    head,
    alertTable(c, {
      title: '风险工单',
      rows,
      actions: c.link('风险线索', 'signals') + registerAlertButton(c),
    }),
  )
}
