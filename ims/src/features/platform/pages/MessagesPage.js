import { companyField } from '../../registry/record-fields.js'
import { recordTable } from '../../registry/record-table.js'

const messages = {
  key: 'messages',
  title: '协同消息',
  editors: ['企业经办人', '核查员'],
  statuses: ['已发送', '待回复', '已回复'],
  fields: [
    { key: 'name', label: '主题' },
    companyField('单位'),
    { key: 'content', label: '消息内容', type: 'textarea' },
    { key: 'reply', label: '回复', type: 'textarea', required: false },
  ],
  beforeSave(values) {
    if (values.reply) values.status = '已回复'
  },
}

export default function MessagesPage(context) {
  return recordTable(context, messages)
}
