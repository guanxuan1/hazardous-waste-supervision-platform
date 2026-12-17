import { measurementRows } from '../measurement-checks.js'
import { measurementTable } from '../measurement-table.js'

function anomalyResult({ score }) {
  if (score == null) return '样本不足'
  return score > 0.35 ? '申报量异常线索' : '未发现偏差'
}

export default function AnomaliesPage(context) {
  return measurementTable(context, {
    title: context.titles.anomalies,
    rows: measurementRows(context.data.batches, { classify: anomalyResult }),
    intro:
      '本地近邻检测（K=3）按废物代码匹配历史已签收样本。第 3 近邻的申报量差距占本次申报量超过 35% 时标记线索。仅供演示，结论由人工核实。',
    columns: [
      ['历史样本', 'peers'],
      ['相对距离', (r) => (r.score == null ? '—' : (r.score * 100).toFixed(1) + '%')],
    ],
  })
}
