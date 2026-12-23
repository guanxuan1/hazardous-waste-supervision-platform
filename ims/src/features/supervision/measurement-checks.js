import { delta } from '../../components/operations/ui.js'

// 近邻样本始终取同代码、较早日期、已签收的批次。各校验表沿用相同的距离排序。
function nearestSamples(batch, batches) {
  const peers = batches.filter((x) => x.date < batch.date && x.code === batch.code && x.received != null)
  const sorted = peers.map((x) => Math.abs(+x.amount - batch.amount)).sort((a, b) => a - b)
  const score = sorted.length >= 3 && +batch.amount > 0 ? sorted[2] / batch.amount : null
  return { peers: peers.length, score }
}

function measurementResult(batch) {
  return delta(batch) == null ? '待签收校验' : '数量一致'
}

export function measurementRows(batches, { include = () => true, classify = measurementResult }) {
  return batches
    .filter(include)
    .map((batch) => {
      const sample = nearestSamples(batch, batches)
      const gap = delta(batch)
      const flag = gap != null && gap !== 0 ? '交接签收偏差' : classify({ ...batch, ...sample })
      return { ...batch, score: sample.score, flag, peers: sample.peers }
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0))
}

export function handoverRows(batches) {
  return measurementRows(batches, { include: (batch) => batch.handover != null })
}

export const anomalyThreshold = 0.35

export function anomalyRows(batches) {
  return measurementRows(batches, {
    classify({ score }) {
      if (score == null) return '样本不足'
      return score > anomalyThreshold ? '申报量异常线索' : '未发现偏差'
    },
  })
}
