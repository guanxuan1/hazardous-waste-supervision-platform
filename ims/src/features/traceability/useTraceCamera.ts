import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { magnify, origin, type Camera, type Point } from './trace-layout'

const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function useTraceCamera(playing: boolean, single: boolean, globe: boolean) {
  const [rotation, turn] = useState({ yaw: 0, pitch: 0, until: 0 })
  function rotate(x: number, y: number) {
    const speed = 2.3 / (Math.max(1, Math.min(size.w, size.h)) * camera.current.k)
    turn((v) => ({
      yaw: v.yaw + x * speed,
      pitch: Math.max(-1.55, Math.min(1.55, v.pitch + y * speed)),
      until: performance.now() + 1300,
    }))
  }
  const host = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ w: 0, h: 0 })
  const [{ x, y, k }, render] = useState(origin)
  const [focused, focus] = useState(false)
  const camera = useRef(origin),
    targetView = useRef(origin)
  const raf = useRef(0)
  const pointers = useRef(new Map<number, Point>())
  const moved = useRef(false)
  const start = useRef(origin)
  const portrait = size.h > size.w
  const unit = Math.min(size.w / (portrait ? 720 : 1280), size.h / (portrait ? 1280 : 720)) || 1
  const center = { x: size.w / 2, y: size.h / 2 }
  const view = {
    k,
    x: center.x + x - (portrait ? 360 : 640) * unit * k,
    y: center.y + y - (portrait ? 640 : 360) * unit * k,
  }
  const go = useCallback(
    (destination: Camera, duration = 0) => {
      targetView.current = destination
      cancelAnimationFrame(raf.current)
      const from = camera.current
      const t0 = performance.now() - Math.min(duration * 0.08, 8)
      const update = (now: number) => {
        const t = duration && playing ? Math.min(1, Math.max(0, (now - t0) / duration)) : 1
        const f = 1 - (1 - t) ** 4
        camera.current =
          t === 1
            ? destination
            : {
                x: from.x + (destination.x - from.x) * f,
                y: from.y + (destination.y - from.y) * f,
                k: from.k + (destination.k - from.k) * f,
              }
        render(camera.current)
        if (t < 1) raf.current = requestAnimationFrame(update)
      }
      update(performance.now())
    },
    [playing],
  )
  const reset = useCallback(() => {
    focus(false)
    go(origin, 440)
  }, [go])
  const move = useCallback(
    (v: Camera) => {
      focus(false)
      const maxX = size.w * v.k * 0.5,
        maxY = size.h * v.k * 0.5
      go({ ...v, x: Math.max(-maxX, Math.min(maxX, v.x)), y: Math.max(-maxY, Math.min(maxY, v.y)) })
    },
    [go, size],
  )
  const zoom = useCallback(
    (ratio: number, p: Point = { x: 0, y: 0 }) => {
      move(magnify(camera.current, ratio, p))
    },
    [move],
  )
  useLayoutEffect(() => {
    const el = host.current!
    const observer = new ResizeObserver(() => {
      resize({ w: el.clientWidth, h: el.clientHeight })
      cancelAnimationFrame(raf.current)
      camera.current = targetView.current = origin
      render(origin)
      focus(false)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf.current)
    }
  }, [])
  useEffect(() => {
    const el = host.current!
    function wheel(e: WheelEvent) {
      if (single) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1)
      if (!delta) return
      focus(false)
      const anchor = { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
      const factor = Math.exp(-Math.max(-450, Math.min(450, delta)) * (e.ctrlKey ? 0.006 : 0.00165))
      const next = magnify(camera.current, (targetView.current.k * factor) / camera.current.k, anchor)
      go(next, 145)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [go, single])

  function fly(p: Point, scale: number, showSteps = false) {
    focus(showSteps)
    go(
      {
        k: scale,
        x: ((portrait ? 360 : 640) - p.x) * unit * scale,
        y: ((portrait ? 640 : 360) - p.y) * unit * scale,
      },
      440,
    )
  }
  const local = (e: PointerEvent) => {
    const rect = host.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
  }
  const release = (e: PointerEvent) => pointers.current.delete(e.pointerId)
  const gestures = {
    onPointerDown(e: PointerEvent) {
      if (single || e.button !== 0) return
      const p = local(e)
      if (!pointers.current.size) {
        start.current = { ...p, k: camera.current.k }
        moved.current = false
      } else moved.current = true
      pointers.current.set(e.pointerId, p)
      const target = e.target as Element
      const capture = target.closest('button') || host.current!
      capture.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent) {
      const map = pointers.current
      const before = map.get(e.pointerId)
      if (!before) return
      const after = local(e)
      if (!moved.current && distance(start.current, after) < 5) return
      moved.current = true
      map.set(e.pointerId, after)
      const other = Array.from(map.values()).find((p) => p !== after)
      if (globe && !other && !focused) {
        rotate(after.x - before.x, after.y - before.y)
        return
      }
      const anchor = other ? middle(other, before) : before
      const end = other ? middle(other, after) : after
      const v = other
        ? magnify(camera.current, distance(other, after) / Math.max(1, distance(other, before)), anchor)
        : camera.current
      move({ ...v, x: v.x + end.x - anchor.x, y: v.y + end.y - anchor.y })
    },
    onLostPointerCapture: release,
    onPointerUp: release,
    onPointerCancel: release,
    onClickCapture(e: React.MouseEvent) {
      if (moved.current && e.detail) {
        e.stopPropagation()
        e.preventDefault()
      }
    },
    onKeyDown(e: React.KeyboardEvent) {
      if (single) return
      if (e.key === 'Escape' || e.key === '0') reset()
      else if (e.key === '+' || e.key === '=') zoom(1.35)
      else if (e.key === '-') zoom(1 / 1.35)
      else if (e.key.startsWith('Arrow')) {
        if (globe && !focused)
          rotate(
            e.key === 'ArrowRight' ? 60 : e.key === 'ArrowLeft' ? -60 : 0,
            e.key === 'ArrowDown' ? 60 : e.key === 'ArrowUp' ? -60 : 0,
          )
        else
          move({
            k,
            x: x + (e.key === 'ArrowRight' ? -60 : e.key === 'ArrowLeft' ? 60 : 0),
            y: y + (e.key === 'ArrowDown' ? -60 : e.key === 'ArrowUp' ? 60 : 0),
          })
      } else return
      e.preventDefault()
    },
  }
  return {
    host,
    rotation,
    gestures,
    size,
    unit,
    portrait,
    view,
    focused,
    reset,
    zoom,
    fly,
    shifted: x !== 0 || y !== 0 || k !== 1,
  }
}
