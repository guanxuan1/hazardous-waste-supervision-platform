import { platformTable } from '../platform-table.js'
import { suggested } from '../../registry/record-fields.js'

const models = {
  key: 'models',
  title: '模型',
  editors: ['运维员'],
  statuses: ['启用', '停用', '未接入'],
  fields: [
    { key: 'name', label: '模型名称' },
    suggested('type', '类型', ({ models }) => models.map((r) => r.type)),
    { key: 'version', label: '模型版本' },
    { key: 'note', label: '用途', type: 'textarea', required: false },
  ],
}

export default function ModelsPage(context) {
  return platformTable(context, models, {
    note: '这里维护模型登记信息。异常研判仅显示本地计算结果，未接入外部模型服务。',
  })
}
