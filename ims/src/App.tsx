import { useEffect, useMemo, useRef } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { systemLogo } from '../../frontend/src/components/brand'
import { identityChanged } from '../../frontend/src/components/account/api'
import { concealWorkspace } from './api/session'
import { dispatchTarget, identify } from './router/navigation'
import { canVisit, landingFor } from './router/audience'
import { Workspace } from './layouts/Workspace'
import { stopReading, useWorkspace, workspaceRefreshMs } from './features/supervision/stores/workspace'
import { isGallery } from './features/registry/archives'

export function App() {
  const { pathname, search } = useLocation()
  const screen = pathname === '/cockpit/screen'
  const route = useMemo(() => identify(screen ? '/dispatch' : pathname, search), [screen, pathname, search])
  const state = useWorkspace(s => s.state)
  const current = useWorkspace(s => s.current)
  const load = useWorkspace(s => s.load)
  const error = useWorkspace(s => s.error)
  const identity = current && JSON.stringify([current.id, current.role, current.companyId, current.zone])
  const previous = useRef<string | null>(null)
  const changed = previous.current !== null && previous.current !== identity
  useEffect(() => {
    if (identity) previous.current = identity
  }, [identity])
  useEffect(() => {
    void load()
    const refreshIdentity = () => {
      concealWorkspace()
      // A new document also clears cached views, open dialogs and pending responses.
      window.location.replace('/ims/')
    }
    const sync = () => {
      // The authenticated snapshot checks the session and carries changes made in other windows.
      if (!document.hidden) void useWorkspace.getState().sync(refreshIdentity)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    const syncIdentity = (event: StorageEvent) => {
      if (event.key === identityChanged) refreshIdentity()
    }
    const interval = window.setInterval(sync, workspaceRefreshMs)
    window.addEventListener('storage', syncIdentity)
    window.addEventListener('pagehide', concealWorkspace)
    window.addEventListener('pageshow', restore)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('storage', syncIdentity)
      window.removeEventListener('pagehide', concealWorkspace)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
      stopReading()
    }
  }, [load])
  if (!state || !current)
    return (
      <div className="startup">
        <img alt="" width={60} src={systemLogo} />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="btn lime" onClick={load}>
              重试
            </button>
          </>
        ) : (
          '正在验证登录状态…'
        )}
      </div>
    )
  const home = '/' + landingFor(current)
  if (route.fallback || !canVisit(current, pathname + search) || (changed && pathname + search !== home))
    return <Navigate replace to={home} />
  if (pathname === '/trace' || pathname.startsWith('/trace/')) {
    return <Navigate replace to={'/' + route.hash.slice(1)} />
  }
  if (route.page === 'registry' && !isGallery(route)) {
    const params = new URLSearchParams(search)
    params.delete('view')
    const path = route.pageId ? '/companies/' + route.pageId : '/companies'
    return <Navigate replace to={path + (params.size ? '?' + params.toString() : '')} />
  }
  if (route.feature === 'logistics' && !screen)
    return <Navigate replace to={dispatchTarget(pathname, search)} />
  return (
    <Workspace
      key={identity}
      state={state}
      route={route}
      current={current}
      entry={screen ? new URLSearchParams(search) : undefined}
    />
  )
}
