import { esc, fmt, tag } from '../../../components/operations/ui.js'
import { readings } from '../../monitoring/readings.js'
import { liquidLevelRule, monitoringSummary, siteRows } from '../../monitoring/site-metrics.js'
import { siteTable } from '../../monitoring/site-table.js'
import { editSite } from '../../registry/records.js'
import { ghost } from '../../shared/record-controls.js'

export default function MonitorPage(context) {
  const rows = siteRows(context)
  const { rule, limit } = liquidLevelRule(context.data.rules)
  const head = monitoringSummary(rows, { rule, limit })
  const trends = readings(rows, context, limit)
  const list = siteTable(context, {
    title: context.titles.monitor,
    rows,
    columns: [
      ['暂存点', 'storage'],
      ['用水量 (m³)', (r) => fmt(r.water)],
      [
        '液位',
        (r) =>
          `<div class="flex"><meter value="${+r.level}" min="0" max="100" high="${Math.min(100, limit)}"></meter>${esc(r.level)}%</div>`,
      ],
      ['监测状态', (r) => tag(!rule ? '未启用' : r.level >= limit ? '液位超限' : '正常')],
    ],
    actions: (site) =>
      context.can('企业经办人', '审批员') ? ghost('更新读数', () => editSite(site, context)) : '',
  })
  return `<div class="stack lg-work">${head}${trends}${list}</div>`
}
