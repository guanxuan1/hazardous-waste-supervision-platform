import { companyField } from '../record-fields.js'

export const checks = {
  key: 'checks',
  title: '检查任务',
  editors: ['核查员'],
  statuses: ['待检查', '检查中', '已完成'],
  fields: [
    { key: 'name', label: '检查项目' },
    companyField('检查对象'),
    { key: 'owner', label: '检查人员' },
    { key: 'note', label: '现场记录', type: 'textarea', required: false },
  ],
  beforeSave(values) {
    if (values.status === '已完成' && !values.note) throw Error('请补充现场检查记录')
  },
}
