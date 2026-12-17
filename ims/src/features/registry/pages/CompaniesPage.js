import { recordTable } from '../record-table.js'
import { companies } from '../resources/companies.js'

export default function CompaniesPage(context) {
  return recordTable(context, companies, {
    byZone: true,
    summary: ['产废企业', '处置单位'],
  })
}
