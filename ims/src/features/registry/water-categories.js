import { suggested } from './record-fields.js'
import { types } from '../workspace/classifications.js'

// Platform identifiers are independent of the business codes stored in wastes.code.
const platformCodes = new Map([
  ['有机废水', 'FS-01'],
  ['酸碱废水', 'FS-02'],
  ['重金属类废水', 'FS-03'],
  ['含油废水', 'FS-04'],
  ['其他', 'FS-05'],
])

export const categories = [...platformCodes.keys()]
export const categoryCode = category => platformCodes.get(category)
export function categoryLabel(category) {
  const code = categoryCode(category)
  return code ? category + ' · ' + code : category
}

export function isHistorical(row) {
  return !categories.includes(row.category)
}

// The catalog exists independently of the codes registered by each workspace.
export function categoryRows(rows) {
  return categories.map((category, index) => {
    const records = rows.filter(row => row.category === category)
    const codes = [...new Set(records.map(row => row.code).filter(Boolean))]
    return {
      id: '废水类别 · 0' + (index + 1),
      category,
      name: category,
      categoryCode: categoryCode(category),
      codes: codes.join('、'),
      count: records.length,
      active: records.filter(row => row.status === '启用').length,
      status: records.length ? '已关联档案' : '暂无关联档案',
    }
  })
}

export const wastes = {
  key: 'wastes',
  title: '废水代码',
  editors: ['审批员'],
  statuses: ['启用', '停用'],
  fields: [
    { key: 'name', label: '废水名称' },
    { key: 'code', label: '业务代码' },
    {
      key: 'category', label: '废水类别', type: 'select',
      options: (_, row) => {
        const values = row.category && isHistorical(row) ? [row.category, ...categories] : categories
        return values.map(value => ({ value, label: categoryLabel(value) }))
      },
    },
    { key: 'objectClass', label: '监管对象分类', type: 'select', options: ['', ...types] },
    suggested('package', '包装方式', ({ wastes }) => wastes.map(row => row.package)),
  ],
}
