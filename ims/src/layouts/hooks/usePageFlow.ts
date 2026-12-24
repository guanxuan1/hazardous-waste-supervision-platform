import { useLayoutEffect, useRef, useState } from 'react'
import { titles, type RouteInfo } from '../../router/navigation'

export function usePageFlow(route: RouteInfo) {
  const main = useRef<HTMLElement>(null)
  // Only mount a page when it is opened. Keep its controls intact while another page is active.
  const [views, setViews] = useState<Record<string, RouteInfo>>(() => ({ [route.page]: route }))
  if (views[route.page]?.hash !== route.hash) setViews({ ...views, [route.page]: route })
  const positions = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    const original = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => {
      history.scrollRestoration = original
    }
  }, [])

  useLayoutEffect(() => {
    document.title = titles[route.page] + ' · 危废监管平台'
    const section = main.current!.querySelector<HTMLElement>(':scope > .fleet-shell:not([hidden])')!
    function align(top = 0) {
      const detail = route.metric ? section.querySelector<HTMLElement>('.metric-scope') : null
      if (detail) {
        detail.focus({ preventScroll: true })
        detail.scrollIntoView({ block: 'start', behavior: 'instant' })
      } else {
        window.scrollTo({ top, behavior: 'instant' })
      }
    }
    align(positions.current.get(route.hash))

    function remember() {
      positions.current.set(route.hash, window.scrollY)
    }
    function repeat(event: MouseEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]')
      if (!link || link.hash !== location.hash) return
      event.preventDefault()
      align()
    }
    window.addEventListener('scroll', remember, { passive: true })
    document.addEventListener('click', repeat)
    return () => {
      window.removeEventListener('scroll', remember)
      document.removeEventListener('click', repeat)
    }
  }, [route])

  return { main, pages: Object.values(views) }
}
