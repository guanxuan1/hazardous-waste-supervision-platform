import { companyField, suggested } from '../record-fields.js'
import { inspectorNames } from '../../shared/record-controls.js'

export const checks = {
  key: 'checks',
  title: '检查任务',
  editors: ['核查员'],
  statuses: ['待检查', '检查中', '已完成'],
  fields: [
    suggested('name', '检查项目', ({ checks }) => ['随机现场检查', ...checks.map((r) => r.name)]),
    companyField('检查对象'),
    {
      key: 'owner',
      label: '检查人员',
      type: 'select',
      options: (data, row, actor) => [
        ...new Set([actor, ...inspectorNames(data), row.owner].filter(Boolean)),
      ],
    },
    { key: 'note', label: '现场记录', type: 'textarea', required: false },
  ],
  beforeSave(values) {
    if (values.status === '已完成' && !values.note) throw Error('请补充现场检查记录')
  },
}
