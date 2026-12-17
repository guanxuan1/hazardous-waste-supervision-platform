import { useLayoutEffect, useRef, type RefObject } from 'react'
import { prism, pin, arrow } from './prism'

export function useCoverMotion(ref: RefObject<HTMLElement | null>, paused: boolean) {
  const clock = useRef(0)
  useLayoutEffect(() => {
    const root = ref.current!
    const type = root.querySelector<HTMLElement>('.fleet-type')!
    const light = root.querySelector<HTMLElement>('.fleet-light')!
    const marker = prism(root.querySelector<HTMLCanvasElement>('.fleet-pin')!, pin)
    const direction = prism(root.querySelector<HTMLCanvasElement>('.fleet-pointer')!, arrow)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      last = 0,
      visible = true
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0
    const moving = () => !reduced.matches && !paused
    function draw() {
      const enabled = moving()
      const progress = enabled
        ? Math.min(1, Math.max(0, -root.getBoundingClientRect().top / root.offsetHeight))
        : 0
      const t = reduced.matches ? 0 : clock.current
      const shift = progress * progress
      type.style.transform = `translate3d(0,${shift * 25}%,0) scale(${1 + progress * 0.19})`
      light.style.transform = `translate3d(${Math.sin(t * 0.36) * 3 + x * 3}%,${Math.sin(t * 0.52) * 2 + y * 2}%,0)`
      marker.draw(
        0.58 + Math.sin(t * 0.82) * 0.52 + x * 0.6 + shift * 3,
        -0.22 + Math.sin(t * 0.47) * 0.17 + y * 0.18,
        0.3 * Math.sin(t),
      )
      direction.draw(
        -0.71 + Math.cos(t * 0.68 + 1.4) * 0.48 - x * 0.55 - progress * 2.4,
        0.2 + Math.sin(t * 0.68) * 0.17 + y * 0.18,
        0.31 * Math.cos(t * 1.17),
      )
    }
    function animate(ms: number) {
      if (!last || ms - last >= 1000 / 40) {
        clock.current += last ? Math.min(ms - last, 64) / 1000 : 0
        last = ms
        x += (tx - x) * 0.09
        y += (ty - y) * 0.09
        draw()
      }
      frame = requestAnimationFrame(animate)
    }
    function update() {
      cancelAnimationFrame(frame)
      last = 0
      if (!visible || document.hidden) return
      draw()
      if (moving()) frame = requestAnimationFrame(animate)
    }
    const resize = new ResizeObserver(() => {
      marker.resize()
      direction.resize()
      update()
    })
    const observe = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      update()
    })
    function point(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return
      tx = e.clientX / window.innerWidth - 0.5
      ty = e.clientY / window.innerHeight - 0.5
    }
    resize.observe(root)
    observe.observe(root)
    reduced.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    root.addEventListener('pointermove', point)
    update()
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      observe.disconnect()
      reduced.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
      root.removeEventListener('pointermove', point)
    }
  }, [ref, paused])
}
