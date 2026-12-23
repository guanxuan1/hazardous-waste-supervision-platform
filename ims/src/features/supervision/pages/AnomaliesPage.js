import { anomalyRows } from '../measurement-checks.js'
import { measurementTable } from '../measurement-table.js'

export default function AnomaliesPage(context) {
  return measurementTable(context, {
    title: context.titles.anomalies,
    rows: anomalyRows(context.data.batches),
    intro:
      '本地近邻检测（K=3）按废物代码匹配历史已签收样本。第 3 近邻的申报量差距占本次申报量超过 35% 时标记线索。仅供演示，结论由人工核实。',
    columns: [
      ['历史样本', 'peers'],
      ['相对距离', (r) => (r.score == null ? '—' : (r.score * 100).toFixed(1) + '%')],
    ],
  })
}
