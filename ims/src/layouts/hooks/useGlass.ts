import { useEffect, type RefObject } from 'react'

// One pointer light for the entire scroll surface. Never update the React page tree on pointer movement.
export function useGlass(main: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = main.current!
    const motion = matchMedia('(prefers-reduced-motion: no-preference)')
    const light = document.createElement('div')
    light.className = 'glass-glint'
    light.hidden = true
    light.setAttribute('aria-hidden', 'true')
    document.body.append(light)
    let frame = 0
    function clear() {
      cancelAnimationFrame(frame)
      light.hidden = true
    }
    function highlight(event: PointerEvent) {
      if (!motion.matches || event.pointerType !== 'mouse') return
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              '.kpi,.lg-ribbon a,.batch-card,.queue-job,.service-tile,.audit-ticket,.van-card,.reportCharts .panel',
            )
          : null
      if (!target) {
        clear()
        return
      }
      const { clientX, clientY } = event
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = target.getBoundingClientRect()
        light.style.borderRadius = getComputedStyle(target).borderRadius
        light.style.left = box.left + 'px'
        light.style.top = box.top + 'px'
        light.style.width = box.width + 'px'
        light.style.height = box.height + 'px'
        light.style.setProperty('--x', clientX - box.left + 'px')
        light.style.setProperty('--y', clientY - box.top + 'px')
        light.hidden = false
      })
    }
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries)
        entry.target.classList.toggle('at-enter', entry.isIntersecting && motion.matches)
    })
    root.querySelectorAll('.fleet-desk-heading').forEach((el) => reveal.observe(el))
    motion.addEventListener('change', clear)
    root.addEventListener('pointermove', highlight)
    root.addEventListener('pointerleave', clear)
    root.addEventListener('pointerdown', clear)
    window.addEventListener('scroll', clear, true)
    return () => {
      clear()
      light.remove()
      reveal.disconnect()
      motion.removeEventListener('change', clear)
      root.removeEventListener('pointermove', highlight)
      root.removeEventListener('pointerleave', clear)
      root.removeEventListener('pointerdown', clear)
      window.removeEventListener('scroll', clear, true)
    }
  }, [main])
}
