import { companyField } from '../record-fields.js'

export const sites = {
  key: 'sites',
  title: '产废点',
  editors: ['审批员', '企业经办人'],
  statuses: ['正常', '停用'],
  trace: true,
  fields: [
    { key: 'name', label: '产废点' },
    companyField('所属企业', '产废企业'),
    { key: 'storage', label: '暂存点' },
    { key: 'code', label: '废物代码', type: 'select', options: ({ wastes }) => wastes.map((w) => w.code) },
    { key: 'capacity', label: '容积(m³)', type: 'number', min: 0 },
    { key: 'level', label: '液位(%)', type: 'number', min: 0, max: 100 },
    { key: 'water', label: '今日用水(m³)', type: 'number', min: 0 },
  ],
}
