import { useEffect, useMemo, useRef } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { getProfile, identityChanged } from '../../frontend/src/components/account/api'
import { concealWorkspace, returnToPortal } from './api/session'
import { dispatchTarget, identify } from './router/navigation'
import { canVisit, landingFor } from './router/audience'
import { Workspace } from './layouts/Workspace'
import { stopReading, useWorkspace } from './features/supervision/stores/workspace'

export function App() {
  const { pathname, search } = useLocation()
  const screen = pathname === '/cockpit/screen'
  const route = useMemo(() => identify(screen ? '/dispatch' : pathname, search), [screen, pathname, search])
  const { state, current, load, error } = useWorkspace()
  const identity = current && JSON.stringify([current.id, current.role, current.companyId, current.zone])
  const previous = useRef<string | null>(null)
  const changed = previous.current !== null && previous.current !== identity
  useEffect(() => {
    if (identity) previous.current = identity
  }, [identity])
  useEffect(() => {
    void load()
    let checking: AbortController | undefined
    const refreshIdentity = () => {
      concealWorkspace()
      // A new document also clears cached views, open dialogs and pending responses.
      window.location.replace('/ims/')
    }
    const checkSession = async () => {
      const actor = useWorkspace.getState().current
      if (!actor || document.hidden || checking) return
      checking = new AbortController()
      try {
        const { user } = await getProfile(checking.signal)
        if (checking.signal.aborted || actor !== useWorkspace.getState().current) return
        if (!user) return returnToPortal()
        if (user.id !== actor.id || user.role !== actor.role || user.companyId !== actor.companyId ||
            user.zone !== actor.zone) refreshIdentity()
      } catch {
        // A network interruption does not imply logout. The next business request still requires a session.
      } finally {
        checking = undefined
      }
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    const syncIdentity = (event: StorageEvent) => {
      if (event.key === identityChanged) refreshIdentity()
    }
    const interval = window.setInterval(checkSession, 60_000)
    window.addEventListener('storage', syncIdentity)
    window.addEventListener('pagehide', concealWorkspace)
    window.addEventListener('pageshow', restore)
    window.addEventListener('focus', checkSession)
    document.addEventListener('visibilitychange', checkSession)
    return () => {
      checking?.abort()
      window.clearInterval(interval)
      window.removeEventListener('storage', syncIdentity)
      window.removeEventListener('pagehide', concealWorkspace)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('focus', checkSession)
      document.removeEventListener('visibilitychange', checkSession)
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
          '正在验证登录状态…'
        )}
      </div>
    )
  const home = '/' + landingFor(current)
  if (route.fallback || !canVisit(current, pathname + search) || (changed && pathname + search !== home))
    return <Navigate replace to={home} />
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
