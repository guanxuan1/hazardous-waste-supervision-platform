import { recordTable } from '../../registry/record-table.js'

const rules = {
  key: 'rules',
  title: '规则',
  editors: ['运维员'],
  statuses: ['启用', '停用', '待配置'],
  fields: [
    { key: 'name', label: '规则名称' },
    { key: 'type', label: '适用场景' },
    { key: 'value', label: '阈值', type: 'number', min: 0 },
    { key: 'unit', label: '单位', required: false },
    { key: 'version', label: '版本' },
  ],
}

export default function RulesPage(context) {
  return recordTable(context, rules, {
    note: '液位达到阈值或计量差额超过设定吨数时自动预警。停用后保留历史工单，其他规则仅登记。',
  })
}
