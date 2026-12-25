import { btn, fmt, icon, link, table, tag } from '../../components/operations/ui.js'
import { workArea } from '../logistics/components/shared.js'
import { ribbon } from '../shared/record-cards.js'
import { batchCards } from './batch-cards.js'
import { batchScope } from './batch-table.js'
import { batchNumber, matchesBatch } from './batch-index.js'
import { waterDetail } from '../shared/water/desk.js'
import { traceModel } from './trace-model.js'
import { trustCell } from './trust.js'

export function traceScope(c) {
  const id = c.pageId
  const pickups = c.data.dossiers.filter((r) => r.kind === 'pickup')
  const selected = pickups.find((r) => matchesBatch(r, id))
  if (selected || id === 'water') {
    const rows = pickups
      .sort((a, b) => Number(b === selected) - Number(a === selected))
      .map((r) => ({
        ...r,
        site: r.waterType,
        waste: r.waterType || '未分类',
        manifest: r.manifestNo || r.id,
        handover: r.collected ?? null,
        received: r.received ?? null,
        disposed: r.disposed ?? null,
      }))
    return { rows, water: true, missing: false }
  }
  const { rows, focus } = batchScope(c)
  const missing = Boolean(id && !focus && (!rows.length || !matchesBatch(rows[0], id)))
  return { rows: missing ? [] : rows, focus, water: false, missing }
}

export default function renderList(c, rows, water) {
  const graph = (b) => link('查看图谱', 'traceability/' + (b.batchNo || b.id), 'compact')
  if (water) {
    return table({
      title: '废水批次',
      rows,
      search: '搜索企业、批次号、联单或凭证',
      filters: [
        ['status', '全部状态'],
        ['zone', '全部辖区'],
      ],
      actions: link('收水联单', 'water/pickup'),
      columns: [
        ['全链批次号', batchNumber],
        ['收水联单', 'id'],
        ['三层可信', trustCell],
        ['企业', 'company'],
        ['废水类别', 'waterType'],
        ['处理中心', 'destination'],
        ['状态', (r) => tag(r.status)],
        ['操作', (r) => graph(r) + btn('证据链', () => waterDetail(c, r), 'compact')],
      ],
    })
  }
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
    graph(b) +
    btn('证据链', () => c.detail(b.id), 'compact') +
    btn('全过程校验', () => traceModel(c, b.id), 'primary compact')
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
        ['全链批次号', batchNumber],
        ['申报单号', 'id'],
        ['三层可信', trustCell],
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
