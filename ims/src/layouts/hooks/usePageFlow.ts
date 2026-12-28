import { useLayoutEffect, useRef, useState } from 'react'
import { systemName } from '../../../../frontend/src/components/brand'
import { titles, type RouteInfo } from '../../router/navigation'
import { workbenchTitle } from '../../router/audience'
import { useWorkspace } from '../../features/supervision/stores/workspace'
import { workspaceNumber } from '../../../../frontend/src/components/account/loginWindows'

// Lazily retain visited views, including each port's deep links, in the current account only.
const initial: Record<string, RouteInfo> = {}

function select(pages: typeof initial, target: RouteInfo) {
  return pages[target.page]?.hash === target.hash ? pages : { ...pages, [target.page]: target }
}

// The reading position is below the sticky header. Only inspect the section boundaries,
// never the individual cards or table rows, even for long data sets.
function sectionIndex(tops: number[], line: number) {
  let lo = 0
  let hi = tops.length
  while (lo + 1 < hi) {
    const i = (lo + hi) >> 1
    if (tops[i] <= line) lo = i
    else hi = i
  }
  return lo
}

function align(section: HTMLElement, route: RouteInfo, top = 0) {
  const detail = route.metric ? section.querySelector<HTMLElement>('.metric-scope') : null
  if (detail) {
    detail.focus({ preventScroll: true })
    detail.scrollIntoView({ block: 'start', behavior: 'instant' })
  } else {
    window.scrollTo({ top, behavior: 'instant' })
  }
}

export function usePageFlow(request: RouteInfo) {
  const user = useWorkspace(s => s.current)
  const main = useRef<HTMLElement>(null)
  const positions = useRef(new Map<string, number>())
  const [views, setViews] = useState(() => select(initial, request))
  const [active, setActive] = useState(request.page)
  // A deep link changes only its target. Keep earlier filters and dispatch focus on return.
  const pages = select(views, request)
  if (pages !== views) setViews(pages)

  useLayoutEffect(() => {
    const container = main.current!
    // Hidden sections stay mounted to retain filters, but have no scroll position.
    const nodes = Array.from(container.querySelectorAll<HTMLElement>(':scope > .fleet-shell:not([hidden])'))
    const section = nodes.find(node => node.dataset.page === request.page)!
    let current = section
    let start = current.offsetTop
    let offset = 0
    let frame = 0
    const oldRestore = history.scrollRestoration
    history.scrollRestoration = 'manual'
    // Measure the section boundaries once per layout change. Reading offsetTop for every
    // section on each scroll frame forces a style and layout pass on the whole page.
    let tops: number[] = []
    let stale = true
    function measure() {
      tops = nodes.map((node) => node.offsetTop)
      stale = false
    }

    function jump() {
      current = section
      setActive(request.page)
      align(section, request, positions.current.get(request.hash))
      measure()
      start = current.offsetTop
      offset = scrollY - start
    }
    jump()

    function track() {
      frame = 0
      if (stale) measure()
      // A different account, sidebar width or report range can resize all preceding
      // sections at once. Keep this section at its previous position below the header.
      const held = tops[nodes.indexOf(current)]
      if (held !== start) {
        start = held
        const max = Math.max(0, current.offsetHeight - Math.min(210, (innerHeight - container.offsetTop) * 0.3) - 1)
        window.scrollTo({ top: start + Math.min(offset, max), behavior: 'instant' })
      }
      if (container.inert || document.querySelector('dialog[open]')) return
      positions.current.set(request.hash, window.scrollY)
      const line = Math.min(210, (innerHeight - container.offsetTop) * 0.3)
      const index = sectionIndex(tops, scrollY + line)
      const visible = nodes[index]
      start = tops[index]
      offset = scrollY - start
      if (visible === current) return
      current = visible
      const page = current.dataset.page!
      setActive(page)
      // Scrolling updates the bookmark without adding history entries or sending a navigation.
      history.replaceState(history.state, '', pages[page].hash)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(track)
    }
    // Native hash navigation can return to the router's last explicit destination after
    // a passive scroll. The router may have the same location and skip its render.
    function revisit() {
      if (location.hash === request.hash && current !== section) jump()
    }
    function repeat(event: MouseEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]')
      if (!link || link.hash !== location.hash) return
      event.preventDefault()
      align(current, pages[current.dataset.page!])
    }
    const observer = new ResizeObserver(() => {
      stale = true
      cancelAnimationFrame(frame)
      track()
    })
    nodes.forEach((node) => observer.observe(node))
    function resized() {
      stale = true
      schedule()
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', resized)
    window.addEventListener('hashchange', revisit)
    document.addEventListener('click', repeat)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      history.scrollRestoration = oldRestore
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', resized)
      window.removeEventListener('hashchange', revisit)
      document.removeEventListener('click', repeat)
    }
  }, [pages, request])

  useLayoutEffect(() => {
    const title = active === 'workbench' && user ? workbenchTitle(user) : titles[active]
    const number = workspaceNumber()
    const prefix = number && user ? '窗口 ' + number + ' · ' + user.role + ' · ' : ''
    document.title = prefix + title + ' · ' + systemName
  }, [active, user])
  return { main, pages: Object.values(pages), active: pages[active] }
}
