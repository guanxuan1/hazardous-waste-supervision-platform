import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { systemName } from '../brand'
import { AccountDialog } from '../account/AccountDialog'
import { getProfile, identityChanged, type AccountUser } from '../account/api'
import { Icon } from '../Icon'
import { workspaceNumber, workspaces } from '../account/loginWindows'
import './login.css'

function useSession() {
  const [open, setOpen] = useState<boolean | 'windows'>(() =>
    location.hash === '#collaboration' ? 'windows' : location.hash === '#login')
  const [user, setUser] = useState<AccountUser | null>(null)
  const request = useRef<AbortController | null>(null)
  const sync = useCallback((next: AccountUser | null) => {
    request.current?.abort()
    setUser(next)
  }, [])

  useEffect(() => {
    const login = () => {
      if (location.hash !== '#login' && location.hash !== '#collaboration') return
      setOpen(location.hash === '#collaboration' ? 'windows' : true)
      history.replaceState(history.state, '', location.pathname + location.search)
    }
    const refresh = () => {
      request.current?.abort()
      setUser(null)
      const controller = new AbortController()
      request.current = controller
      getProfile(controller.signal)
        .then((profile) => {
          if (!controller.signal.aborted) setUser(profile.user)
        })
        .catch(() => {
          if (!controller.signal.aborted) setUser(null)
        })
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setOpen(false)
        refresh()
      }
    }
    const changed = (event: StorageEvent) => {
      if (event.key !== identityChanged) return
      setOpen(false)
      refresh()
    }
    if (location.hash === '#login' || location.hash === '#collaboration') login()
    else refresh()
    window.addEventListener('hashchange', login)
    window.addEventListener('pageshow', restore)
    window.addEventListener('storage', changed)
    return () => {
      request.current?.abort()
      window.removeEventListener('hashchange', login)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('storage', changed)
    }
  }, [])

  return { user, open, setOpen, sync }
}

const SessionContext = createContext<ReturnType<typeof useSession> | null>(null)

export function PortalSession({ children }: { children: ReactNode }) {
  const session = useSession()
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export function usePortalSession() {
  const session = useContext(SessionContext)
  if (!session) throw Error('门户未初始化账号会话')
  return session
}

export function Login() {
  const { user, open, setOpen, sync } = usePortalSession()
  useEffect(() => {
    const number = workspaceNumber()
    if (number) document.title = '窗口 ' + number + ' · ' + (user?.role ?? workspaces[number - 1].name) + ' · ' + systemName
  }, [user])
  return (
    <>
      <button
        type="button"
        className="portal-login"
        aria-haspopup="dialog"
        aria-label={user ? user.name + '，个人中心' : '登录'}
        title={user?.name}
        onClick={() => setOpen(true)}
      >
        <Icon name="account" />
        <span>{user ? user.name : '登录'}</span>
      </button>
      {open && <AccountDialog key={String(open)} sync={sync} close={() => setOpen(false)} portal showWindows={open === 'windows'} />}
    </>
  )
}
