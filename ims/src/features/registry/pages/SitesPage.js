import { levelMetrics } from '../level-metrics.js'
import { recordTable } from '../record-table.js'
import { sites } from '../resources/sites.js'

export default function SitesPage(context) {
  return recordTable(context, sites, { byZone: true, metrics: levelMetrics(context, '产废点总数') })
}
