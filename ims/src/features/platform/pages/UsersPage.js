import { platformTable } from '../platform-table.js'
import { users } from '../resources.js'

export default function UsersPage(context) {
  return platformTable(context, users, {
    note:
      context.role === '演示管理员'
        ? '这里维护平台岗位账号。初始口令由本机管理员分发。企业员工请由所属企业在个人中心添加。'
        : '本页由平台管理员维护。企业主账号可点击右上角姓名进入个人中心，新增本企业员工。',
  })
}
