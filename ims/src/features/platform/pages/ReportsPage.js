import { companyField, suggested } from '../../registry/record-fields.js'
import { platformTable } from '../platform-table.js'

const reports = {
  key: 'reports',
  title: '报送记录',
  editors: ['企业经办人'],
  statuses: ['草稿', '待审核', '已报送'],
  fields: [
    suggested('name', '报表名称', ({ reports }) => reports.map((r) => r.name)),
    companyField('申报单位'),
    { key: 'period', label: '统计月份', type: 'month' },
    { key: 'note', label: '报送内容', type: 'textarea', required: false },
  ],
}

export default function ReportsPage(context) {
  return platformTable(context, reports, {
    note: '报送流程在本机演示，不向外部监管系统提交。',
  })
}
