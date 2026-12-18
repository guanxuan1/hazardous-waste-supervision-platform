import { staffRoles, suggested } from '../../registry/record-fields.js'
import { setChoices } from '../../../components/operations/form.js'
import { platformTable } from '../platform-table.js'

const users = {
  key: 'users',
  title: '岗位账号',
  editors: [],
  statuses: ['启用', '停用'],
  canDelete: (row) => row.account !== 'demo00',
  fields: [
    suggested('name', '姓名', ({ people }) => people.filter((r) => r.status === '正常').map((r) => r.name)),
    { key: 'account', label: '账号' },
    { key: 'role', label: '岗位', type: 'select', options: ['演示管理员', ...staffRoles] },
    suggested('company', '所属机构', ({ companies, users }) => [
      ...companies.map((r) => r.name),
      ...users.map((r) => r.company),
    ]),
  ],
  onEdit({ role, company }, row, data) {
    const sync = () => {
      const type =
        role.value === '企业经办人' ? '产废企业' : ['处置员', '驾驶员'].includes(role.value) ? '处置单位' : ''
      const options = data.companies
        .filter((c) => !type || (c.type === type && c.status === '正常'))
        .map((c) => c.name)
      if (!type) options.push(...data.users.map((r) => r.company))
      const previous = options.includes(company.value) ? company.value : ''
      setChoices(company, options, previous, !type)
    }
    role.addEventListener('change', sync)
    sync()
  },
}

export default function UsersPage(context) {
  return platformTable(context, users, {
    note:
      context.role === '演示管理员'
        ? '这里维护平台岗位账号。初始口令由本机管理员分发。企业员工请由所属企业在个人中心添加。'
        : '本页由平台管理员维护。企业主账号可点击右上角姓名进入个人中心，新增本企业员工。',
  })
}
