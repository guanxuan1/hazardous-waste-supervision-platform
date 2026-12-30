import { permitArchive } from '../../shared/water/materials.js'
import { recordTable } from '../record-table.js'
import { companies } from '../resources/companies.js'

export default function CompaniesPage(context) {
  // The enterprise snapshot also contains destination options for contract forms.
  const rows = context.role === '企业经办人'
    ? context.data.companies.filter(row => row.id === context.current.companyId)
    : context.data.companies
  return permitArchive(context) + recordTable(context, companies, {
    rows, byZone: true, extraColumns: [['企业编号', 'id']],
    summary: companies.statuses.concat(rows.some(r=>r.status === '注销') ? ['注销'] : []),
  })
}
