import { recordTable } from '../record-table.js'
import { sites } from '../resources/sites.js'

export default function SitesPage(context) {
  return recordTable(context, sites, {
    byZone: true,
    summary: ['正常', '停用'],
  })
}
