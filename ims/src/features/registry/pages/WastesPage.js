import { recordTable } from '../record-table.js'
import { suggested } from '../record-fields.js'

const wastes = {
  key: 'wastes',
  title: '废物类别',
  editors: ['审批员'],
  statuses: ['启用', '停用'],
  fields: [
    { key: 'name', label: '废物名称' },
    { key: 'code', label: '废物代码' },
    suggested('category', '废物类别', ({ wastes }) => wastes.map((r) => r.category)),
    suggested('package', '包装方式', ({ wastes }) => wastes.map((r) => r.package)),
  ],
}

export default function WastesPage(context) {
  return recordTable(context, wastes, { filters: [['package', '全部包装']] })
}
