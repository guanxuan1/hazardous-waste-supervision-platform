import { staffRoles } from '../../registry/record-fields.js'
import { recordTable } from '../../registry/record-table.js'

const users = {
  key: 'users',
  title: '岗位账号',
  editors: [],
  statuses: ['启用', '停用'],
  canDelete: (row) => row.account !== 'demo00',
  fields: [
    { key: 'name', label: '姓名' },
    { key: 'account', label: '账号' },
    { key: 'role', label: '岗位', type: 'select', options: ['演示管理员', ...staffRoles] },
    { key: 'company', label: '所属机构' },
  ],
}

export default function UsersPage(context) {
  return recordTable(context, users, {
    note: '启用账号可在右上角切换，办理权限随岗位变化。演示环境未接入身份认证。',
  })
}
