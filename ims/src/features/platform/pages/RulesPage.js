import { platformTable } from '../platform-table.js'
import { suggested } from '../../registry/record-fields.js'

const rules = {
  key: 'rules',
  title: '规则',
  editors: ['运维员'],
  statuses: ['启用', '停用', '待配置'],
  fields: [
    { key: 'name', label: '规则名称' },
    suggested('type', '适用场景', ({ rules }) => rules.map((r) => r.type)),
    { key: 'value', label: '阈值', type: 'number', min: 0 },
    suggested('unit', '单位', ({ rules }) => ['%', '吨', 'm³', 'kg', ...rules.map((r) => r.unit)], {
      required: false,
    }),
    { key: 'version', label: '版本' },
  ],
}

export default function RulesPage(context) {
  return platformTable(context, rules, {
    note: '液位达到阈值或计量差额超过设定吨数时自动预警。停用后保留历史工单，其他规则仅登记。',
  })
}
