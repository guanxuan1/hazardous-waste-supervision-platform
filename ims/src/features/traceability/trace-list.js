import { btn, fmt, icon, link, table } from '../../components/operations/ui.js'
import { workArea } from '../logistics/components/shared.js'
import { ribbon } from '../shared/record-cards.js'
import { batchCards } from './batch-cards.js'
import { batchScope } from './batch-table.js'

export default function renderList(c, showOrder) {
  const { rows } = batchScope(c)
  const head = ribbon([
    ['batches', 'Package', '产废批次', rows.length, '批'],
    [
      'approval?metric=待审批',
      'ClipboardList',
      '待审批',
      rows.filter((r) => r.status === '待审批').length,
      '批',
    ],
    ['manifests/linked', 'Link', '已关联联单', rows.filter((r) => r.manifest).length, '批'],
    ['receipts', 'BadgeCheck', '已登记回执', rows.filter((r) => r.receipt).length, '份'],
  ])
  const actions = (b) =>
    btn('查看图谱', () => showOrder(b.id), 'compact') +
    btn('证据链', () => c.detail(b.id), 'compact') +
    link('全过程追溯', 'trace/' + b.id, 'primary compact')
  const quantities = [
    ['申报', 'amount'],
    ['交接', 'handover'],
    ['签收', 'received'],
    ['处置', 'disposed'],
  ]
  return workArea(
    head,
    table({
      title: '批次追踪',
      rows,
      search: '搜索批次、企业、联单或回执',
      filters: [
        ['status', '全部状态'],
        ['zone', '全部园区'],
      ],
      visual: batchCards(c, actions),
      actions: link('废水申报', 'water') + link('申报审批' + icon('ArrowUpRight', 15), 'approval', 'primary'),
      columns: [
        ['批次编号', 'id'],
        ['产废企业', 'company'],
        ['产废点', 'site'],
        ['状态', 'status'],
        ['联单编号', 'manifest'],
        ['回执编号', 'receipt'],
        ...quantities.map(([label, key]) => [
          label + '量 (吨)',
          (b) => (b[key] == null ? '待登记' : fmt(b[key])),
        ]),
        ['操作', actions],
      ],
    }),
  )
}
