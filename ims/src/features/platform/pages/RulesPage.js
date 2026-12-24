import { platformTable } from '../platform-table.js'
import { rules } from '../resources.js'

export default function RulesPage(context) {
  return platformTable(context, rules, {
    note: '液位达到阈值或计量差额超过设定吨数时自动预警。停用后保留历史工单，其他规则仅登记。',
  })
}
