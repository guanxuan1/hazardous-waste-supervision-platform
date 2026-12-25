import { btn, delta, icon, kpis } from '../../../components/operations/ui.js'
import { applications, pendingTask } from '../../workspace/water-tasks'
import { openWaterHub } from '../../shared/water/hub'
import { workArea } from '../../logistics/components/shared.js'
import { alertTable } from '../alert-table.js'
import { registerAlertButton } from '../alert-actions.js'
import { bindRiskFilters, riskOverview, riskOrder } from '../risk-overview.js'
import { verificationFlow } from '../verification-flow.js'
import '../supervision.css'
import '../water-reviews.css'
import { waterKinds } from '../../shared/water/sections'

function waterReviews(c) {
  const kinds = waterKinds(c.current ?? c.role)
  const rows = applications(c.data.dossiers).filter(row => kinds.includes(row.kind))
  const enterprise = c.role === '企业经办人'
  const overview = !c.current || c.can('运维员')
  const count = rows.filter(overview ? pendingTask : (r) => r.mine).length
  const title = enterprise ? '我的废水台账' : '废水收件箱'
  return '<section class="sv-water" aria-label="零散废水监管">' +
    '<strong>' + icon('Droplets', 18) + '零散工业废水</strong>' +
    btn(title + '<b>' + (overview ? '待办 ' : '待我办理 ') + count + '</b>', () => openWaterHub('inbox'), 'sv-water-inbox') +
    (c.can('审批员') ? btn('入驻审核', () => openWaterHub('registration'), 'sv-water-registration') : '') +
    btn(enterprise ? '拉水申请' : '收水核查', () => openWaterHub('pickup'), 'sv-water-inspect') +
    (kinds.includes('quality') ? btn(enterprise ? '污染物检测报告' : '检测备案', () => openWaterHub('quality'), 'sv-water-quality') : '') +
    '</section>'
}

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
    waterReviews(c),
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
