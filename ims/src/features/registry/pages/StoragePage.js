import { levelMetrics } from '../level-metrics.js'
import { fmt, tag } from '../../../components/operations/ui.js'
import { recordTable } from '../record-table.js'
import { sites } from '../resources/sites.js'

export default function StoragePage(context) {
  return recordTable(context, sites, {
    page: 'storage',
    byZone: true,
    metrics: levelMetrics(context, '暂存设施总数'),
    columns: [
      ['暂存点', 'storage'],
      ['产废点', 'name'],
      ['所属单位', 'company'],
      ['容量 (m³)', 'capacity'],
      ['剩余容积 (m³)', (row) => fmt((row.capacity * (100 - row.level)) / 100)],
      ['液位', (row) => tag(row.level + '%')],
    ],
  })
}
