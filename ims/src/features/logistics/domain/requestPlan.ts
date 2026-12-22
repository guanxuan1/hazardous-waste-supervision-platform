import { http } from '../../../api/http/client'

export interface Output {
  version: number
  model: string
  plans: unknown[]
  candidates: unknown[]
  excluded: Record<string, unknown>
}

function valid(value: unknown): value is Output {
  const data = value as Output
  return (
    Number.isSafeInteger(data?.version) &&
    typeof data.model === 'string' &&
    Array.isArray(data.plans) &&
    data.plans.length === 2 &&
    data.plans.every(
      (p) =>
        !!p &&
        typeof p === 'object' &&
        'groups' in p &&
        Array.isArray(p.groups) &&
        'feasible' in p &&
        typeof p.feasible === 'boolean',
    ) &&
    Array.isArray(data.candidates) &&
    !!data.excluded
  )
}

export function requestPlan(ids: string, signal: AbortSignal) {
  return http.get('/models/dispatch', valid, { signal, params: { ids } })
}
