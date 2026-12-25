import { fmt, kpis, sum, link } from '../../../components/operations/ui.js'
import { theoryCards } from '../check-cards.js'
import { siteRows } from '../../monitoring/site-metrics.js'
import { siteTable } from '../../monitoring/site-table.js'

export default function TheoryPage(context) {
  const rows = siteRows(context)
  const total = rows.filter((r) => r.count)
  const head = kpis(
    [
      ['有试剂记录', total.length, '个点位', 'ClipboardCheck'],
      ['缺少记录', rows.length - total.length, '个点位', 'TriangleAlert'],
      ['理论产废量', fmt(sum(total, 'theory')), '吨'],
      ['当日申报量', fmt(sum(total, 'real')), '吨'],
    ],
    [
      { match: (r) => r.count > 0 },
      { match: (r) => !r.count },
      { match: (r) => r.count > 0 },
      { match: (r) => r.count > 0 && r.real > 0 },
    ],
  )
  const hint =
    '<div class="bar hint"><span>下表按点位汇总试剂台账估算量。逐批核算请打开批次的“全过程校验”，分摊试剂并选择生效系数。</span>' +
    '<div class="flex">' + link('系数参数表', 'rules') + link('批次追溯', 'trace') + '</div></div>'
  const list = siteTable(context, {
    title: context.titles.theory,
    rows,
    cards: theoryCards,
    columns: [
      ['试剂记录', 'count'],
      ['理论量 (吨)', (r) => (r.count ? fmt(r.theory) : '缺少记录')],
      ['申报量 (吨)', (r) => fmt(r.real)],
      ['申报减理论 (吨)', (r) => (r.count ? fmt(r.real - r.theory) : '—')],
    ],
  })
  return `<div class="stack lg-work">${head}${hint}${list}</div>`
}
