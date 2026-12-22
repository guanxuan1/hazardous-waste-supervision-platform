import { kpis } from '../../components/operations/ui.js'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import './sites.css'

export function levelMetrics(context, title) {
  const { rule, limit } = liquidLevelRule(context.data.rules)
  const alert = row => row.level >= limit
  return rows => kpis([
    [title, rows.length, '个', 'Layers'],
    ['正常', rows.filter(r => r.status === '正常').length, '个', 'CircleCheck'],
    ['停用', rows.filter(r => r.status === '停用').length, '个', 'Pause'],
    ['覆盖园区', new Set(rows.map(r => r.zone)).size, '个', 'MapPin'],
    ['液位预警', rule ? rows.filter(alert).length : '—', rule ? '个' : '', 'TriangleAlert',
      rule ? '液位 ≥ ' + limit + '%' : '规则未启用'],
  ], [{}, { filter: { status: '正常' } }, { filter: { status: '停用' } }, { group: 'zone' }, { match: alert }])
}
