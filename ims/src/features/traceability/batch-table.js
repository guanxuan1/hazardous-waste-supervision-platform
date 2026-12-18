import { btn, esc, fmt, icon, kpis, link, table, tag } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { declare } from './batch-actions.js'

// 点位和企业链接缩小表格范围。批次链接保留完整列表，将目标批次排在最前。
export function batchScope(c, compare) {
  const { data: d, pageId } = c
  const focus = d.sites.find((s) => s.id === pageId) || d.companies.find((s) => s.id === pageId)
  const rows = d.batches.filter((b) => {
    if (!focus) return true
    if (focus.storage) return b.company === focus.company && b.site === focus.name
    return b.company === focus.name || b.destination === focus.name
  })
  if (compare) rows.sort(compare)
  if (pageId && !focus) rows.sort((a, b) => Number(b.id === pageId) - Number(a.id === pageId))
  return { rows, focus }
}

export function batchSummary(rows) {
  return kpis([
    ['产废批次', rows.length, '批', 'Package'],
    ['待审批', rows.filter((b) => b.status === '待审批').length, '批', 'ClipboardList'],
    ['待关联联单', rows.filter((b) => !b.manifest).length, '批', 'Link'],
    ['已完成处置', rows.filter((b) => b.status === '已处置').length, '批', 'CheckCheck'],
  ])
}

export const manifestColumn = ['联单编号', (r) => esc(r.manifest || '待关联')]

export function trackingLink(batch) {
  if (!batch.plate) return ''
  return batch.status === '已派车'
    ? link('路线预演', 'dispatch/' + batch.id)
    : link('查看轨迹', 'dispatch/' + batch.id)
}

export function batchTable(c, { rows, focus }, { title, reference, actions, detailLabel = '详情' }) {
  return table({
    title: focus ? focus.name : title,
    rows,
    search: '企业、批次、车牌、联单、回执',
    filters: [
      ['status', '全部状态'],
      ['zone', '全部辖区'],
      ['waste', '全部废物'],
    ],
    actions: focus
      ? link('显示全部', 'trace')
      : c.can('企业经办人')
        ? btn(icon('Plus', 16) + '新增申报', () => declare(c), 'primary')
        : '',
    columns: [
      ['批次编号', (r) => ghost(esc(r.id), () => c.detail(r.id))],
      ['产废企业', 'company'],
      ['产废点', 'site'],
      ['废物名称', 'waste'],
      reference,
      ['申报量 (吨)', (r) => fmt(r.amount)],
      ['状态', (r) => tag(r.status)],
      ['操作', (r) => `<div class="flex">${ghost(detailLabel, () => c.detail(r.id))}${actions(r, c)}</div>`],
    ],
  })
}
