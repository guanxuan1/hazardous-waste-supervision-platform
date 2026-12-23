import { delta, kpis } from '../../../components/operations/ui.js'
import { workArea } from '../../logistics/components/shared.js'
import { alertTable } from '../alert-table.js'
import { registerAlertButton } from '../alert-actions.js'
import { bindRiskFilters, riskOverview, riskOrder } from '../risk-overview.js'
import { verificationFlow } from '../verification-flow.js'
import '../supervision.css'

export default function SupervisionPage(c) {
  const { alerts, checks, batches } = c.data
  const open = alerts.filter((r) => r.status !== '已办结')
  const measured = batches.filter((r) => delta(r) != null)
  const head = kpis(
    [
      [
        '未办结工单',
        open.length,
        '单',
        'ShieldAlert',
        '其中高风险 ' + open.filter((r) => r.level === '高风险').length + ' 单',
      ],
      [
        '复核中',
        open.filter((r) => r.status === '复核中').length,
        '单',
        'ClipboardCheck',
        '待补证 ' + open.filter((r) => r.status === '待补证').length + ' 单',
      ],
      [
        '计量偏差',
        measured.filter((r) => delta(r) !== 0).length,
        '批',
        'Scale',
        '可比对 ' + measured.length + ' 批',
      ],
      [
        '待检查',
        checks.filter((r) => r.status === '待检查').length,
        '项',
        'Shuffle',
        '检查任务共 ' + checks.length + ' 项',
      ],
    ],
    ['alerts/open', 'review/reviewing', 'variance/gap', 'checks/queued'],
  )
  return workArea(
    verificationFlow(c),
    head,
    riskOverview(alerts),
    alertTable(c, {
      title: '风险工单',
      rows: [...alerts].sort(riskOrder),
      bindFilters: bindRiskFilters,
      actions: c.link('风险线索', 'signals') + registerAlertButton(c),
    }),
  )
}
