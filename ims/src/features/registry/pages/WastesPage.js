import { btn, icon, link, table } from '../../../components/operations/ui.js'
import { card, facts, feature } from '../../shared/record-cards.js'
import { waterArt } from '../archive-art.js'
import { archiveDeck } from '../archive-deck.js'
import { canEdit, editRecord } from '../record-actions.js'
import { recordTable } from '../record-table.js'
import { categories, categoryCode, categoryLabel, categoryRows, isHistorical, wastes } from '../water-categories.js'

import '../water-categories.css'

const categoryFilter = ['category', '全部废水类别', { values: categories }]
const tones = ['teal', 'blue', 'violet', 'amber', 'slate']

function addCode(context, category = '') {
  return canEdit(wastes, context)
    ? btn(icon('Plus', 16) + '新增废水代码', () => editRecord(wastes, { category }, context), 'primary')
    : ''
}

function codeList(context) {
  const { pageId, data } = context
  const history = pageId === 'history'
  const category = categories.find((_, i) => pageId === 'cat-' + (i + 1))
  const rows = history ? data.wastes.filter(isHistorical)
    : category ? data.wastes.filter(row => row.category === category)
    : pageId === 'codes' ? data.wastes.filter(row => !isHistorical(row))
    : data.wastes // Direct links to existing record IDs must still resolve.
  const title = history ? '历史档案' : categoryLabel(category) || '业务档案'
  return recordTable(context, wastes, {
    rows: rows.map(row => ({ ...row, categoryCode: categoryCode(row.category) })),
    metrics: () => `<div class="record-scope">${link('← 返回废水分类', 'wastes', 'compact')}
      <strong>${title} · ${rows.length} 条</strong></div>`,
    actions: () => history ? '' : addCode(context, category),
    extraColumns: [
      ...(history ? [] : [['平台分类代码', 'categoryCode']]),
      ['规则版本', 'ruleVersion'], ['属性判定依据', 'classBasis'],
    ],
    filters: [...(category || history ? [] : [categoryFilter]), ['objectClass', '全部监管对象'], ['package', '全部包装']],
  })
}

export default function WastesPage(context) {
  if (context.pageId || context.metric) return codeList(context)
  const rows = categoryRows(context.data.wastes)
  const history = context.data.wastes.filter(isHistorical)
  const path = row => 'wastes/cat-' + (categories.indexOf(row.category) + 1)
  const actions = row => link('查看明细 ' + icon('ArrowUpRight', 15), path(row)) + addCode(context, row.category)
  const visual = archiveDeck(context, '分类卡', 'Layers', row => card(context, row, {
    title: row.category,
    tone: tones[categories.indexOf(row.category)],
    sub: '零散工业废水类别',
    body: feature('Droplets', '平台分类代码', row.categoryCode,
      row.codes ? '业务代码 · ' + row.codes.split('、')[0] + (row.codes.includes('、') ? ' 等' : '') : '',
      waterArt(row.category)) +
      facts([['登记记录', row.count + ' 条'], ['已启用', row.active + ' 条']]),
    actions: actions(row),
  }))
  const list = table({
    title: context.titles.wastes,
    rows,
    visual,
    search: '搜索废水类别或代码',
    filters: [categoryFilter],
    actions: link('业务档案', 'wastes/codes', 'compact') +
      link('历史档案 · ' + history.length, 'wastes/history', 'compact') + addCode(context),
    columns: [
      ['废水类别', 'category'], ['平台分类代码', 'categoryCode'],
      ...(rows.some(row => row.codes) ? [['业务代码', 'codes']] : []),
      ['登记记录', 'count'], ['已启用', 'active'], ['操作', actions],
    ],
  })
  return `<div class="stack lg-work water-catalog">${list}</div>`
}
