import { fmt, kpis, sum } from '../../../components/operations/ui.js'
import { siteRows } from '../../monitoring/site-metrics.js'
import { siteTable } from '../../monitoring/site-table.js'

export default function TheoryPage(context) {
  const rows = siteRows(context)
  const total = rows.filter((r) => r.count)
  const head = kpis([
    ['有试剂记录', total.length, '个点位'],
    ['理论产废量', fmt(sum(total, 'theory')), '吨'],
    ['当日申报量', fmt(sum(total, 'real')), '吨'],
  ])
  const hint =
    '<div class="hint">以试剂台账记录的消耗量（kg）乘对应产废系数，按点位汇总并折算为吨。示例台账按当日消耗登记，需核实统计周期。</div>'
  const list = siteTable(context, {
    title: context.titles.theory,
    rows,
    columns: [
      ['试剂记录', 'count'],
      ['理论量 (吨)', (r) => (r.count ? fmt(r.theory) : '缺少记录')],
      ['申报量 (吨)', (r) => fmt(r.real)],
      ['申报减理论 (吨)', (r) => (r.count ? fmt(r.real - r.theory) : '—')],
    ],
  })
  return `<div class="stack">${head}${hint}${list}</div>`
}
