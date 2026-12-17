import { recordTable } from '../record-table.js'

const wastes = {
  key: 'wastes',
  title: '废物类别',
  editors: ['审批员'],
  statuses: ['启用', '停用'],
  fields: [
    { key: 'name', label: '废物名称' },
    { key: 'code', label: '废物代码' },
    { key: 'category', label: '废物类别' },
    { key: 'package', label: '包装方式' },
  ],
}

export default function WastesPage(context) {
  return recordTable(context, wastes)
}
