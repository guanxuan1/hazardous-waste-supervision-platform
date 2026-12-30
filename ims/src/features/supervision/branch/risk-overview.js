import { btn, icon, kpis } from '../../../components/operations/ui.js'
import { openWaterHub } from '../../shared/water/hub'
import { waterKinds } from '../../shared/water/sections'
import { jurisdictionRows } from '../../shared/jurisdiction'
import { applications, pendingTask } from '../../workspace/water-tasks'
import { canVisit } from '../../../router/audience'
import { workArea } from '../../logistics/components/shared.js'
import { alertTable } from '../alert-table.js'
import { registerAlertButton } from '../alert-actions.js'
import { bindRiskFilters, riskOverview, riskOrder } from '../risk-overview.js'
import { stationRows } from '../water-measurements.js'
import '../supervision.css'
import '../water-reviews.css'

function waterReviews(c) {
  const kinds = waterKinds(c.current)
  if (!kinds.length) return ''
  const rows = applications(c.data.dossiers).filter(row => kinds.includes(row.kind))
  const count = rows.filter(c.role === '运维员' ? pendingTask : r => r.mine).length
  return '<section class="sv-water" aria-label="零散废水监管">' +
    '<strong>' + icon('Droplets', 18) + '零散工业废水</strong>' +
    btn('废水收件箱<b>' + count + '</b>', () => openWaterHub('inbox'), 'sv-water-inbox') +
    (kinds.includes('pickup') ? btn('收运申请', () => openWaterHub('pickup'), 'sv-water-inspect') : '') +
    '</section>'
}

export default function renderOverview(c) {
  const { alerts, dossiers } = c.data
  const open = alerts.filter(r => r.status !== '已办结')
  const stations = stationRows(dossiers)
  const metrics = [
    ['未办结工单', open.length, '单', 'ShieldAlert', '高风险 ' + open.filter(r => r.level === '高风险').length + ' 单', 'alerts/open'],
    ['复核中', open.filter(r => r.status === '复核中').length, '单', 'ClipboardCheck', '待补证 ' + open.filter(r => r.status === '待补证').length + ' 单', 'review/reviewing'],
    ['现场偏差', stations.filter(r => r.difference != null && r.difference !== 0).length, '站', 'Scale', '本站实测量减申请量', 'variance/gap'],
    ['现场核量', stations.length, '站', 'ScanLine', '已有计量记录', 'cross'],
  ].filter(metric => canVisit(c.current, metric[5]))
  return workArea(
    waterReviews(c),
    metrics.length ? kpis(metrics.map(m => m.slice(0, 5)), metrics.map(m => m[5])) : '',
    riskOverview(jurisdictionRows(c, alerts)),
    alertTable(c, {
      title: '风险工单',
      rows: [...alerts].sort(riskOrder),
      bindFilters: bindRiskFilters,
      actions: (canVisit(c.current, 'signals') ? c.link('风险线索', 'signals') : '') + registerAlertButton(c),
    }),
  )
}
