import { companyField } from '../record-fields.js'
import { recordTable } from '../record-table.js'

const contracts = {
  key: 'contracts',
  title: '合同',
  editors: ['审批员'],
  statuses: ['生效中', '已到期', '已终止'],
  fields: [
    { key: 'name', label: '合同名称' },
    companyField('产废企业', '产废企业'),
    companyField('处置单位', '处置单位', 'destination'),
    { key: 'expiry', label: '有效期至', type: 'date' },
  ],
}

export default function ContractsPage(context) {
  return recordTable(context, contracts, { byZone: true })
}
