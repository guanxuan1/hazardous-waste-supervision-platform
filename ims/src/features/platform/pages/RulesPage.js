import { link } from '../../../components/operations/ui.js'
import { platformTable } from '../platform-table.js'
import { rules } from '../resources.js'

export default function RulesPage(context) {
  const table = platformTable(context, rules, {
    note: '液位达到阈值或计量差额超过设定吨数时自动预警。停用后保留历史工单，其他规则仅登记。',
  })
  return '<div class="stack">' + link('监管对象分类矩阵与版本发布', 'governance/matrix', 'btn') + table + '</div>'
}
