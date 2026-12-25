import { useEffect, useMemo, useState } from 'react'
import type { View } from '../supervision/operations'
import { getTrace } from './trace-query'
import { stages, type EvidenceStage, type Order } from './trace-stages'

type Response = { id: string; version: number } & (
  | { batch: Order; rows: EvidenceStage[] }
  | { error: string }
)

// Request the selected batch only. A late reply must never populate a different timeline.
export function useTraceSteps(order: Order | undefined, { data, version }: View['context']) {
  const id = order?.kind === 'pickup' ? undefined : order?.id
  const [result, setResult] = useState<Response>()
  // An explicit workspace reload can retry a failed read without a version change.
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    const { signal } = controller
    getTrace(id, version, signal)
      .then((trace) => {
        if (!('batch' in trace) || trace.batch.id !== id || !trace.stages) throw Error('无法定位本批次的校验记录')
        if (!signal.aborted) setResult({ id, version, batch: trace.batch, rows: trace.stages })
      })
      .catch((e) => {
        if (!signal.aborted) setResult({ id, version, error: e.message || '校验记录加载失败' })
      })
    return () => controller.abort()
  }, [id, version, data])
  const current = result && result.id === id && result.version === version ? result : undefined
  const steps = useMemo(() => {
    if (order?.kind === 'pickup') return stages(order, data, [])
    return current && 'batch' in current ? stages(current.batch, data, current.rows) : []
  }, [order, data, current])
  return { steps, error: current && 'error' in current ? current.error : undefined }
}
