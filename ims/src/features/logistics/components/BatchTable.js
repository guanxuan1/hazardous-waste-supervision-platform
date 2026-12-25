import { esc, event, tag, btn } from '../../../components/operations/ui.js'
import { workflow, canProcess } from '../domain/stages.js'
import { openLogisticsAction } from '../actions/batchActions.js'
import { batchNumber } from '../../traceability/batch-index.js'

export const actionFor = (r, c, style = 'primary compact') => {
  const step = workflow[r.status]
  if (!step) return ''
  if (!canProcess(step, c, r)) return `<small class="muted">${esc(r.tripWait || step[2] + '办理')}</small>`
  return btn(step[1], () => openLogisticsAction(step[0], r.id, c), style)
}

export const companyColumn = [
  '产废单位',
  (r) => `${esc(r.company)}<small class="lg-sub">${esc(r.site)}</small>`,
]
export const wasteColumn = ['废物类别', (r) => `${esc(r.waste)}<small class="lg-sub">${esc(r.code)}</small>`]
export const statusColumn = ['状态', (r) => tag(r.status)]
export const batchColumn = (c) => [
  '全链批次号 / 申报单号',
  (r) => batchNumber(r) + ` <button class="lg-id" ${event(() => c.detail(r.id))}>${esc(r.id)}</button>`,
]

export const list = (
  c,
  title,
  rows,
  columns,
  actions = '',
  filters = [
    ['status', '全部状态'],
    ['zone', '全部园区'],
  ],
  visual,
) =>
  c.table({
    title,
    rows,
    visual: visual && {
      ...visual,
      key: 'lg-view:' + c.page,
      render: (part, all) => '<div class="lg-visual">' + visual.render(part, all) + '</div>',
    },
    actions,
    filters,
    search: c.page === 'forecast' ? '搜索点位、企业或废物代码' : '搜索编号、企业、车牌或废物',
    columns: columns.map(([label, k, opts]) => [
      label,
      typeof k === 'string' ? (r) => esc(r[k] || '—') : k,
      opts,
    ]),
  })
