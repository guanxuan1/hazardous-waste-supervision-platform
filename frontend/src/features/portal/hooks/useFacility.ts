import { useEffect, useRef, useState, type CSSProperties } from 'react'

export function useFacility(full: boolean) {
  const scene = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const [diagram, setDiagram] = useState<CSSProperties>({})
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const element = scene.current
    const view = picture.current
    const overlay = layer.current
    const copy = text.current
    if (!element || !view || !overlay || !copy) return

    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let point: { x: number; y: number } | null = null
    function resize() {
      const width = overlay?.clientWidth || 0
      const height = overlay?.clientHeight || 0
      const scale = Math.max(width / 1672, height / 941)
      setDiagram({
        width: 1672 * scale,
        height: 941 * scale,
        left: (width - 1672 * scale) * 0.62,
        top: (height - 941 * scale) * 0.5,
      })
      schedule()
    }
    const update = () => {
      frame = 0
      const y = Math.max(0, scrollY)
      const h = element.offsetHeight
      const visible = !document.hidden && y < h
      const moving = visible && !reduce.matches
      setHidden(!visible)
      const scale = moving ? 1 + (0.058 * y) / h : 1
      view.style.transform = moving ? 'translateY(' + y * 0.2 + 'px) scale(' + scale + ')' : ''
      copy.style.transform = moving ? 'translateY(' + y * 0.105 + 'px)' : ''
      if (moving && point && !full) {
        const bounds = view.getBoundingClientRect()
        overlay.style.setProperty('--x', (point.x - bounds.left) / scale + 'px')
        overlay.style.setProperty('--y', (point.y - bounds.top) / scale + 'px')
        overlay.classList.add('peek')
      } else overlay.classList.remove('peek')
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    function move(event: PointerEvent) {
      if (full || reduce.matches || event.pointerType === 'touch') return
      point =
        event.target instanceof Element && event.target.closest('a,button')
          ? null
          : { x: event.clientX, y: event.clientY }
      schedule()
    }
    function leave() {
      point = null
      schedule()
    }

    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', leave)
    window.addEventListener('scroll', schedule, { passive: true })
    document.addEventListener('visibilitychange', schedule)
    reduce.addEventListener('change', schedule)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
      window.removeEventListener('scroll', schedule)
      document.removeEventListener('visibilitychange', schedule)
      reduce.removeEventListener('change', schedule)
    }
  }, [full])

  return { scene, picture, layer, text, diagram, hidden }
}
