import { delta } from '../../components/operations/ui.js'
import { anomalyThreshold, nearestSamples } from './nearest-samples.js'

export { anomalyThreshold }

export function lastInventory(batch) {
  return batch.observations?.findLast(o => o.kind === 'ledger')?.check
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

export function anomalyRows(batches) {
  return measurementRows(batches, {
    classify({ score }) {
      if (score == null) return '样本不足'
      return score > anomalyThreshold ? '申报量异常线索' : '未发现偏差'
    },
  })
}
