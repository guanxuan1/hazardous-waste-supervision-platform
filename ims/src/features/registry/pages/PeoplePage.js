import { companyField, staffRoles } from '../record-fields.js'
import { recordTable } from '../record-table.js'

const people = {
  key: 'people',
  title: '人员',
  editors: ['审批员'],
  statuses: ['正常', '停用'],
  fields: [
    { key: 'name', label: '姓名' },
    { key: 'role', label: '岗位', type: 'select', options: staffRoles },
    companyField('所属单位'),
    { key: 'phone', label: '联系电话' },
    { key: 'expiry', label: '资质到期日', type: 'date' },
  ],
}

export default function PeoplePage(context) {
  return recordTable(context, people, { byZone: true, filters: [['role', '全部岗位']] })
}
