import { useCallback, useEffect, useRef, useState } from 'react'
import { imsHref } from '../../features/portal/content/catalog'
import { AccountDialog } from '../account/AccountDialog'
import { getProfile, identityChanged, type AccountUser } from '../account/api'
import { Icon } from '../Icon'
import './login.css'

export function Login() {
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<AccountUser | null>(null)
  const request = useRef<AbortController | null>(null)
  const sync = useCallback((next: AccountUser | null) => {
    request.current?.abort()
    setUser(next)
  }, [])

  useEffect(() => {
    const refresh = () => {
      request.current?.abort()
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
    refresh()
    window.addEventListener('pageshow', restore)
    window.addEventListener('storage', changed)
    return () => {
      request.current?.abort()
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('storage', changed)
    }
  }, [])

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
      {open && <AccountDialog sync={sync} close={() => setOpen(false)} workspaceHref={imsHref('registry')} />}
    </>
  )
}
