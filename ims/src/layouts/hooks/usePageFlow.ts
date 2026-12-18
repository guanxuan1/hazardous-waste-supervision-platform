import { useLayoutEffect, useRef, useState } from 'react'
import { identify, pageOrder, titles, type RouteInfo } from '../../router/navigation'

const initial: Record<string, RouteInfo> = Object.fromEntries(pageOrder.map((page) => [page, identify(page)]))

function select(pages: typeof initial, target: RouteInfo) {
  return pages[target.page].hash === target.hash ? pages : { ...pages, [target.page]: target }
}

// The reading position is below the sticky header. Only inspect the section boundaries,
// never the individual cards or table rows, even for long data sets.
function sectionAt(nodes: HTMLElement[], line: number) {
  let lo = 0
  let hi = nodes.length
  while (lo + 1 < hi) {
    const i = (lo + hi) >> 1
    if (nodes[i].offsetTop <= line) lo = i
    else hi = i
  }
  return nodes[lo]
}

function align(section: HTMLElement, route: RouteInfo) {
  const detail = route.metric ? section.querySelector<HTMLElement>('.metric-scope') : null
  const target = detail ?? section
  detail?.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start', behavior: 'instant' })
}

export function usePageFlow(request: RouteInfo) {
  const main = useRef<HTMLElement>(null)
  const [views, setViews] = useState(() => select(initial, request))
  const [active, setActive] = useState(request.page)
  // A deep link changes only its target. Keep earlier filters and dispatch focus on return.
  const pages = select(views, request)
  if (pages !== views) setViews(pages)

  useLayoutEffect(() => {
    const container = main.current!
    const nodes = Array.from(container.children) as HTMLElement[]
    const section = nodes[pageOrder.indexOf(request.page)]
    let current = section
    let start = current.offsetTop
    let offset = 0
    let frame = 0
    const oldRestore = history.scrollRestoration
    history.scrollRestoration = 'manual'

    function jump() {
      current = section
      setActive(request.page)
      align(section, request)
      start = current.offsetTop
      offset = scrollY - start
    }
    jump()

    function track() {
      frame = 0
      // A different account, sidebar width or report range can resize all preceding
      // sections at once. Keep this section at its previous position below the header.
      const top = current.offsetTop
      const line = Math.min(210, (innerHeight - container.offsetTop) * 0.3)
      if (top !== start) {
        start = top
        const max = Math.max(0, current.offsetHeight - line - 1)
        window.scrollTo({ top: start + Math.min(offset, max), behavior: 'instant' })
      }
      if (container.inert || document.querySelector('dialog[open]')) return
      const visible = sectionAt(nodes, scrollY + line)
      start = visible.offsetTop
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
      cancelAnimationFrame(frame)
      track()
    })
    nodes.forEach((node) => observer.observe(node))
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('hashchange', revisit)
    document.addEventListener('click', repeat)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      history.scrollRestoration = oldRestore
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('hashchange', revisit)
      document.removeEventListener('click', repeat)
    }
  }, [pages, request])

  useLayoutEffect(() => {
    document.title = titles[active] + ' · 危废监管平台'
  }, [active])
  return { main, pages, active: pages[active] }
}
