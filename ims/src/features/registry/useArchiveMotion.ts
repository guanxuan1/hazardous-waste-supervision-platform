import { useLayoutEffect, useRef, useState } from 'react'
import { wrap } from './archives'

type Move = (index: number, instant?: boolean) => void

// Update the individual transforms without rendering the entire React tree every frame.
export function useArchiveMotion(group: string, initial: number, startPaused: boolean) {
  const gallery = useRef<HTMLElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const move = useRef<Move>(() => {})
  const [current, setCurrent] = useState(initial)
  const [paused, setPaused] = useState(startPaused)
  const [reduced, setReduced] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)

  useLayoutEffect(() => {
    const root = gallery.current!
    const track = strip.current!
    const cards = Array.from(track.querySelectorAll<HTMLElement>('.archive-slide'))
    const count = cards.length
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const sky = root.querySelector<HTMLElement>('.archive-sky')!
    const glow = root.querySelector<HTMLElement>('.archive-trail')!
    const trail = Array.from(glow.querySelectorAll('i'))
    const points = trail.map(() => ({ x: 0, y: 0 }))
    let frame = 0
    let visible = false
    let last = 0
    let position = wrap(initial, count)
    let target = position
    let index = position
    let idleUntil = 0
    let lastWheel = -Infinity
    let wheelDelta = 0
    let hover: number | null = null
    let drag: { id: number, x: number, start: number, time: number, width: number } | null = null
    let moved = false
    let mouseX = 0
    let mouseY = 0
    let inside = false
    let nextHitTest = 0
    let light = 0
    let width = 1
    let height = 1
    let pivot = 0
    let top = 0
    let left = 0

    function measure() {
      const box = root.getBoundingClientRect()
      width = box.width || 1
      pivot = cards[0].offsetWidth / width
      height = box.height || 1
      top = box.top
      left = box.left
    }

    function paint() {
      const next = wrap(Math.round(position), count)
      if (index !== next) {
        index = next
        setCurrent(index)
      }
      const pull = (mouseX - points[3].x) / width
      cards.forEach((card, i) => {
        const d = wrap(i - position + count / 2, count) - count / 2
        const angle = d * .29
        const depth = 1 - Math.cos(angle)
        const x = 385 * Math.sin(angle)
        const distance = mouseX / width - .5 - x * pivot / 100
        const bend = Math.max(-8, Math.min(8, pull * 48)) * Math.exp(-12 * distance * distance) * light
        const opacity = Math.max(0, Math.min(1, (count / 2 - Math.abs(d)) * 2))
        card.style.transform = `translate(-50%, -50%) translate(${x}%, ${-depth * 12}%) perspective(1450px) rotateY(${d * 14}deg) skewX(${-bend}deg) scale(${1 - depth * .44})`
        card.style.zIndex = String(10 - Math.round(Math.abs(d)))
        card.style.opacity = String(opacity)
        card.style.pointerEvents = opacity < .25 ? 'none' : ''
        card.style.setProperty('--shade', String(Math.abs(d) * .145))
        card.style.setProperty('--fringe', bend * .52 + 'px')
      })
    }

    function preview(i: number | null) {
      if (hover === i) return
      hover = i
      setHovered(i)
    }

    function tick(time: number) {
      frame = 0
      const dt = Math.max(0, Math.min(50, time - last))
      last = time
      // A composited transform can move a card under a stationary pointer without firing pointerover.
      if (inside && !drag && time >= nextHitTest) {
        nextHitTest = time + 80
        identify(document.elementFromPoint(mouseX + left, mouseY + top))
      }
      const previous = position
      const hadLight = light > 0
      if (!drag) {
        if (time > idleUntil && root.dataset.paused !== 'true' && !track.querySelector(':focus-visible') && !root.dataset.opening &&
            !root.closest('[inert]') && !document.querySelector('dialog[open]')) {
          target += dt / (hover === null ? 8800 : 13200)
        }
        position += (target - position) * (1 - Math.exp(-dt / 145))
        if (Math.abs(target - position) < .0004) position = target
      }
      if (light > 0) {
        const follow = 1 - Math.exp(-dt / 38)
        points.forEach((point, i) => {
          point.x += ((i ? points[i - 1].x : mouseX) - point.x) * follow
          point.y += ((i ? points[i - 1].y : mouseY) - point.y) * follow
          trail[i].style.transform = `translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%)`
        })
        light = Math.max(0, light - dt / 650)
        glow.style.opacity = String(light)
        sky.style.transform = `translate3d(${(points[2].x / width - .5) * -26}px,${(points[2].y / height - .5) * -10}px,0)`
      }
      if (hadLight || previous !== position) paint()
      schedule()
    }

    function schedule() {
      if (!frame && visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick)
    }

    function reset() {
      cancelAnimationFrame(frame)
      frame = 0
      last = performance.now()
      idleUntil = last + 900
      light = 0
      glow.style.opacity = '0'
      sky.style.transform = ''
      drag = null
      track.dataset.dragging = 'false'
      hover = null
      setHovered(null)
      setReduced(motion.matches)
      position = target = Math.round(target)
      setCurrent(wrap(position, count))
      measure()
      paint()
      schedule()
    }
    move.current = (i, instant = false) => {
      idleUntil = performance.now() + 2800
      target = position + wrap(i - position + count / 2, count) - count / 2
      if (instant || motion.matches) {
        position = target
        paint()
      }
    }

    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || drag || root.dataset.opening) return
      e.preventDefault()
      if (e.timeStamp - lastWheel < 250) return
      const amount = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      wheelDelta += amount * (e.deltaMode ? 20 : 1)
      if (Math.abs(wheelDelta) < 28) return
      lastWheel = e.timeStamp
      move.current(Math.round(target) + Math.sign(wheelDelta))
      wheelDelta = 0
    }

    function down(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return
      moved = false
      drag = { id: e.pointerId, x: e.clientX, start: position, time: e.timeStamp, width: cards[0].offsetWidth }
    }

    function pointer(e: PointerEvent) {
      if (!e.isPrimary) return
      if (e.pointerType === 'mouse' && !motion.matches) {
        inside = true
        mouseX = e.clientX - left
        mouseY = e.clientY - top
        if (!light) points.forEach(point => Object.assign(point, { x: mouseX, y: mouseY }))
        light = 1
      }
      if (!drag || e.pointerId !== drag.id || !e.buttons) return
      const distance = drag.x - e.clientX
      if (!moved && Math.abs(distance) < 6) return
      moved = true
      track.setPointerCapture(e.pointerId)
      track.dataset.dragging = 'true'
      preview(null)
      position = target = drag.start + distance / drag.width
      paint()
    }

    function release(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      if (moved) {
        const distance = position - drag.start
        const drift = motion.matches ? 0 : Math.min(1, Math.abs(distance * 70 / Math.max(80, e.timeStamp - drag.time)))
        const steps = Math.abs(distance) > .16 ? Math.sign(distance) * Math.max(1, Math.round(Math.abs(distance) + drift)) : 0
        move.current(Math.round(drag.start) + steps)
      }
      track.dataset.dragging = 'false'
      drag = null
    }

    function identify(element: Element | null) {
      const card = element?.closest<HTMLElement>('.archive-slide')
      preview(card && track.contains(card) ? cards.indexOf(card) : null)
    }
    function over(e: PointerEvent) {
      if (e.pointerType === 'mouse' && !drag) identify(e.target as Element)
    }
    function swipe(e: TouchEvent) {
      if (e.touches.length === 1 && e.cancelable) e.preventDefault()
    }
    function suppressDragClick(e: MouseEvent) {
      if (moved && e.detail) e.preventDefault()
    }

    const events = new AbortController()
    const { signal } = events
    track.addEventListener('pointerdown', down, { signal })
    window.addEventListener('pointerup', release, { signal, capture: true })
    track.addEventListener('pointercancel', release, { signal })
    track.addEventListener('lostpointercapture', e => { if (e.target === track) release(e) }, { signal })
    track.addEventListener('touchmove', swipe, { passive: false, signal })
    track.addEventListener('click', suppressDragClick, { capture: true, signal })
    root.addEventListener('pointermove', pointer, { signal })
    root.addEventListener('pointerover', over, { signal })
    root.addEventListener('pointerleave', () => {
      inside = false
      preview(null)
    }, { signal })
    root.addEventListener('wheel', wheel, { passive: false, signal })
    motion.addEventListener('change', reset, { signal })
    document.addEventListener('visibilitychange', reset, { signal })
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0
      reset()
    })
    observer.observe(root)
    const size = new ResizeObserver(measure)
    size.observe(root)
    reset()
    return () => {
      observer.disconnect()
      size.disconnect()
      events.abort()
      cancelAnimationFrame(frame)
    }
  }, [group, initial])

  return { gallery, strip, move, current, paused, setPaused, reduced, hovered }
}
