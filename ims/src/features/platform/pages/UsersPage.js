import { platformTable } from '../platform-table.js'
import { users } from '../resources.js'

export default function UsersPage(context) {
  if (context.role !== '演示管理员' && !context.data.users.length)
    return '<section class="gridcard"><h3>用户与权限</h3><p>当前岗位无权查阅平台账号清单。请由平台管理员维护岗位和授权。</p></section>'
  return platformTable(context, users, {
    note:
      context.role === '演示管理员'
        ? '这里维护平台岗位账号。初始口令由本机管理员分发。企业员工请由所属企业在个人中心添加。'
        : '本页由平台管理员维护。企业主账号可点击右上角姓名进入个人中心，新增本企业员工。',
  })
}
