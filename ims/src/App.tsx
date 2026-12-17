import { useEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { identify } from './router/navigation'
import { Workspace } from './layouts/Workspace'
import { stopReading, useWorkspace } from './features/supervision/stores/workspace'

export function App() {
  const { pathname } = useLocation()
  const route = useMemo(() => identify(pathname), [pathname])
  const { state, current, load, error } = useWorkspace()
  useEffect(() => {
    void load()
    return stopReading
  }, [load])
  if (!state || !current)
    return (
      <div className="startup">
        <img alt="" width={60} src="/assets/logo.svg" />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="btn lime" onClick={load}>
              重试
            </button>
          </>
        ) : (
          '正在载入监管工作台…'
        )}
      </div>
    )
  return <Workspace state={state} route={route} current={current} />
}
