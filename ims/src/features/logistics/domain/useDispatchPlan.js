import { useEffect, useState } from 'react'
import { requestPlan, requestVehicles } from './requestPlan'

export function useVehicles(id, version) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!id) return
    const ctrl = new AbortController()
    requestVehicles(id, version, ctrl.signal).then(
      (data) => { if (!ctrl.signal.aborted) setResult({ id, version, data }) },
      (error) => { if (!ctrl.signal.aborted) setResult({ id, version, error: error.message }) },
    )
    return () => ctrl.abort()
  }, [id, version])
  if (!id) return null
  return result?.id === id && result.version === version ? result : { loading: true }
}

export function bestPlan(output) {
  return output?.plans.filter((p) => p.feasible).sort((a, b) => b.score - a.score)[0]
}

// A preview may contain at most 40 jobs. Fetch only the candidate facts for
// further batches, keeping their independent route solutions out of the UI.
export function usePoolCandidates(ids, version, first) {
  const [extra, setExtra] = useState(null)
  const list = ids.slice(40).join(',')
  useEffect(() => {
    if (!list || !first) return
    const ctrl = new AbortController()
    const queue = list.split(',')
    async function collect() {
      const candidates = []
      const excluded = {}
      while (queue.length) {
        const next = await requestPlan(queue.splice(0, 40).join(','), ctrl.signal)
        if (ctrl.signal.aborted) return
        if (next.version !== version) throw Error('快照版本已变化，请刷新后重试')
        candidates.push(...next.candidates)
        Object.assign(excluded, next.excluded)
      }
      setExtra({ first, list, candidates, excluded })
    }
    collect().catch((error) => {
      if (!ctrl.signal.aborted) setExtra({ first, list, error: error.message || '部分车辆匹配失败' })
    })
    return () => ctrl.abort()
  }, [version, list, first])
  if (!first || first !== extra?.first || list !== extra.list) return { data: first }
  if (extra.error) return { data: first, error: extra.error }
  return {
    data: {
      ...first,
      candidates: [...first.candidates, ...extra.candidates],
      excluded: { ...first.excluded, ...extra.excluded },
    },
  }
}

// Preserve the supplied order. It becomes part of both the route and the adoption command.
export function useDispatchPlan(ids, version, { plate, ordered, weights } = {}) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const list = ids.join(',')
  const key = JSON.stringify([version, list, plate, ordered, weights, attempt])
  useEffect(() => {
    if (!list) {
      setResult(null)
      return
    }
    const ctrl = new AbortController()
    requestPlan(list, ctrl.signal, { plate, ordered, weights })
      .then((output) => {
        if (ctrl.signal.aborted) return
        if (output.version !== version) throw Error('快照版本已变化，请刷新后再计算')
        const requested = list.split(',')
        const matches = (items) =>
          items.length === requested.length && requested.every((id) => items.includes(id))
        if (
          !matches(output.candidates.map((c) => c.id)) ||
          output.plans.some((p) => p.feasible && !matches(p.groups.flatMap((g) => g.added)))
        ) {
          throw Error('方案任务与本次选择不一致，请重新计算')
        }
        setResult({ key, output })
      })
      .catch((error) => {
        if (!ctrl.signal.aborted) setResult({ key, error: error.message || '预演加载失败' })
      })
    return () => ctrl.abort()
  }, [key, version, list, plate, ordered, weights])
  const current = result?.key === key ? result : null
  return {
    output: current?.output,
    error: current?.error,
    loading: !!list && !current,
    retry: () => setAttempt((i) => i + 1),
  }
}
