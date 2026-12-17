import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { imsHref, type ImsRoute } from '../../features/portal/content/catalog'

const NavigateContext = createContext<((href: string) => void) | null>(null)

export function TransitionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'incoming' | 'outgoing' | null>(null)
  const pending = useRef<number | null>(null)

  useEffect(() => {
    let entryTimer: number | undefined
    if (!window.location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState('incoming')
      entryTimer = window.setTimeout(() => setState((s) => (s === 'incoming' ? null : s)), 720)
    }
    function reset(event: PageTransitionEvent) {
      if (!event.persisted) return
      pending.current = null
      setState(null)
    }
    window.addEventListener('pageshow', reset)
    return () => {
      window.clearTimeout(entryTimer)
      if (pending.current !== null) window.clearTimeout(pending.current)
      window.removeEventListener('pageshow', reset)
    }
  }, [])

  function navigate(href: string) {
    if (pending.current !== null) return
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
  onPreview?: () => void
}

export function ImsLink({ to, children, className, id, onPreview }: Props) {
  const navigate = useContext(NavigateContext)
  const href = imsHref(to)
  return (
    <a
      href={href}
      className={className}
      id={id}
      onPointerEnter={onPreview}
      onFocus={onPreview}
      onClick={(event) => {
        if (
          !navigate ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          matchMedia('(prefers-reduced-motion: reduce)').matches
        )
          return
        event.preventDefault()
        navigate(href)
      }}
    >
      {children}
    </a>
  )
}
