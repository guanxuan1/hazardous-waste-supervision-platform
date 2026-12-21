import { useEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { identityChanged } from '../../frontend/src/components/account/api'
import { identify } from './router/navigation'
import { DispatchScreen } from './features/analysis/screen/DispatchScreen'
import { Workspace } from './layouts/Workspace'
import { stopReading, useWorkspace } from './features/supervision/stores/workspace'

export function App() {
  const { pathname, search } = useLocation()
  const route = useMemo(() => identify(pathname, search), [pathname, search])
  useEffect(() => {
    if (route.fallback) history.replaceState(history.state, '', '#' + route.page)
  }, [route])
  const { state, current, load, error } = useWorkspace()
  useEffect(() => {
    void load()
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void load()
    }
    const syncIdentity = (event: StorageEvent) => {
      if (event.key === identityChanged) void load()
    }
    window.addEventListener('storage', syncIdentity)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('storage', syncIdentity)
      window.removeEventListener('pageshow', restore)
      stopReading()
    }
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
  if (route.page === 'cockpit' && route.pageId === 'screen')
    return <DispatchScreen key={current.id + current.role} snapshot={state} current={current} />
  return <Workspace state={state} route={route} current={current} />
}
