import { http } from '../../api/http/client'
import type { EvidenceStage, Order } from './trace-stages'

type TraceResult =
  | { version: number; choices: Order[] }
  | { version: number; batch: Order; stages?: EvidenceStage[] }

function validTrace(value: unknown): value is TraceResult {
  if (!value || typeof value !== 'object') return false
  const x = value as Record<string, unknown>
  if (!Number.isSafeInteger(x.version)) return false
  if (Array.isArray(x.choices)) return true
  const batch = x.batch as Order | undefined
  if (!batch?.id) return false
  return batch.kind === 'pickup' || (
    !!x.checks && Array.isArray(x.stages) && x.stages.length > 0 &&
    x.stages.every((s) => typeof s?.name === 'string' && typeof s.done === 'boolean' && typeof s.detail === 'string')
  )
}

export async function getTrace(ref: string, version: number, signal?: AbortSignal) {
  const result = await http.get('/trace', validTrace, { params: { ref }, signal })
  if (result.version !== version) throw Error('数据已更新，请刷新工作区')
  return result
}
