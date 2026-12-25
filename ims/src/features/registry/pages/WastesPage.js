import { recordTable } from '../record-table.js'
import { suggested } from '../record-fields.js'

import { types } from '../../workspace/classifications.js'

const categories = ['有机废水', '酸碱废水', '重金属类废水', '含油废水', '其他']

function categoryOptions({ wastes }) {
  return [...new Set([...categories, ...wastes.map((row) => row.category).filter(Boolean)])]
}

const wastes = {
  key: 'wastes',
  title: '废水类别',
  editors: ['审批员'],
  statuses: ['启用', '停用'],
  fields: [
    { key: 'name', label: '废水名称' },
    { key: 'code', label: '废水代码' },
    suggested('category', '废水类别', categoryOptions),
    { key:'objectClass',label:'监管对象分类',type:'select',options:['',...types] },
    suggested('package', '包装方式', ({ wastes }) => wastes.map((r) => r.package)),
  ],
}

export default function WastesPage(context) {
  return recordTable(context, wastes, {
    note: '预设废水类别包括' + categories.join('、') + '。',
    filters: [
      ['category', '全部废水类别', { values: categoryOptions(context.data) }],
      ['objectClass', '全部监管对象'],
      ['package', '全部包装'],
    ],
  })
}
