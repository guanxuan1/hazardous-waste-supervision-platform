import { measurementCards } from './check-cards.js'
import { delta, esc, fmt, kpis, table, tag } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { raise } from './alert-actions.js'

export const weightColumns = [
  ['交接 (吨)', (r) => fmt(r.handover)],
  ['签收 (吨)', (r) => fmt(r.received)],
]

function checkActions(r, c) {
  const issue = c.data.alerts.find((a) => a.batch === r.id)
  const evidence = ghost('证据', () => c.detail(r.id))
  if (issue) return evidence + ghost('工单', () => c.alert(issue))
  return evidence + (c.can('核查员') ? ghost('转核查', () => raise(c, r)) : '')
}

export function measurementTable(c, { title, rows, intro, columns }) {
  const checked = rows.filter((r) => delta(r) != null)
  return `<div class="stack lg-work">${kpis(
    [
      ['参与分析', rows.length, '批', 'Layers'],
      ['待核对', rows.length - checked.length, '批', 'Scale'],
      ['已完成签收', checked.length, '批', 'PackageCheck'],
      ['计量偏差', checked.filter((r) => delta(r) !== 0).length, '批'],
    ],
    [
      {},
      { match: (r) => delta(r) == null },
      { match: (r) => delta(r) != null },
      { match: (r) => delta(r) != null && delta(r) !== 0 },
    ],
  )}<div class="hint">${esc(intro)}</div>${table({
    title,
    rows,
    visual: measurementCards(c, (r) => checkActions(r, c)),
    filters: [
      [
        'flag',
        '全部结果',
        c.pageId === 'gap'
          ? {
              initial: '交接签收偏差',
              values: Array.from(new Set(['交接签收偏差', ...rows.map((r) => r.flag)])),
            }
          : undefined,
      ],
      ['zone', '全部辖区'],
    ],
    columns: [
      ['批次编号', 'id'],
      ['企业', 'company'],
      ['申报 (吨)', (r) => fmt(r.amount)],
      ...columns,
      ['核对结果', (r) => tag(r.flag)],
      ['操作', (r) => checkActions(r, c)],
    ],
  })}</div>`
}
