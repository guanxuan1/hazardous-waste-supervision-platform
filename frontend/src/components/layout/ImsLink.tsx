import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { imsHref, type ImsRoute } from '../../features/portal/content/catalog'
import { usePortalSession } from './Login'

export function usePortalNavigation() {
  const navigate = useContext(NavigateContext)
  if (!navigate) throw Error('门户未初始化导航')
  return navigate
}

const NavigateContext = createContext<((href: string) => void) | null>(null)

export function TransitionProvider({ children }: { children: ReactNode }) {
  const { user, setOpen } = usePortalSession()
  const [state, setState] = useState<'outgoing' | null>(null)
  const pending = useRef<number | null>(null)

  useEffect(() => {
    function reset(event: PageTransitionEvent) {
      if (!event.persisted) return
      pending.current = null
      setState(null)
    }
    window.addEventListener('pageshow', reset)
    return () => {
      if (pending.current !== null) window.clearTimeout(pending.current)
      window.removeEventListener('pageshow', reset)
    }
  }, [])

  function navigate(href: string) {
    if (!user) {
      setOpen(true)
      return
    }
    if (pending.current !== null) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.location.assign(href)
      return
    }
    setState('outgoing')
    pending.current = window.setTimeout(() => window.location.assign(href), 275)
  }

  return (
    <NavigateContext.Provider value={navigate}>
      {children}
      {state && <div aria-hidden="true" className={'curtain ' + state} />}
    </NavigateContext.Provider>
  )
}

type Props = {
  to: ImsRoute
  children: ReactNode
  className?: string
  id?: string
  current?: boolean
}

export function ImsLink({ to, children, className, id, current }: Props) {
  const navigate = usePortalNavigation()
  const { user } = usePortalSession()
  return (
    <a
      href={user ? imsHref(to) : '/#login'}
      aria-haspopup={user ? undefined : 'dialog'}
      aria-current={current || undefined}
      className={className}
      id={id}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return
        event.preventDefault()
        navigate(imsHref(to))
      }}
    >
      {children}
    </a>
  )
}
