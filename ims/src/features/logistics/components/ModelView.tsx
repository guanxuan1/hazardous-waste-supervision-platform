import { useEffect, useState } from 'react'
import { requestPlan, type Output } from '../domain/requestPlan'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { Operations, View } from '../../supervision/operations'

type Props = View & {
  ids: string
  render: (context: Operations, output: Output) => string
}
export function ModelView({ context, ids, render }: Props) {
  const key = JSON.stringify([ids, context.version, context.current?.id, context.current?.role])
  const [result, setResult] = useState<{ key: string; output?: Output; error?: string }>()
  useEffect(() => {
    const ctrl = new AbortController()
    requestPlan(ids, ctrl.signal)
      .then((output) => {
        if (!ctrl.signal.aborted) setResult({ key, output })
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setResult({ key, error: e.message })
      })
    return () => ctrl.abort()
  }, [key, ids])
  if (result?.key !== key)
    return (
      <div className="panel" role="status">
        正在计算建议方案…
      </div>
    )
  const output = result.output
  if (!output || output.version !== context.version)
    return (
      <div className="panel stack" role="alert">
        {result.error || '工作区版本已变化，请刷新后重新计算'}
        <button className="btn" onClick={() => context.reload()}>
          重新加载
        </button>
        <a className="btn ghost" href="#tasks">
          返回任务看板
        </a>
      </div>
    )
  return <OperationPage context={context} render={(c) => render(c, output)} />
}
