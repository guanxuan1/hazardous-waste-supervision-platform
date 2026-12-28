import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { randomSource, relations, type Camera, type Point, type Scene, type Star } from './trace-layout'

type Particle = Point & { u: number; v: number; z: number; radius: number; alpha: number; color: string }
function clouds(scene: Scene) {
  const rand = randomSource(8637)
  const upright = scene.h > scene.w
  function project(x: number, y: number, color: string, radius: number, alpha: number): Particle {
    const lon = ((upright ? 1 - y / scene.h : x / scene.w) - 0.5) * 6.06 + 0.32
    const lat = ((upright ? x / scene.w : y / scene.h) - 0.5) * 2.73
    const ring = Math.cos(lat)
    return { x, y, u: ring * Math.sin(lon), v: Math.sin(lat), z: ring * Math.cos(lon), radius, alpha, color }
  }
  const stars = scene.stars.map((s) => project(s.x, s.y, s.group.color, s.size, 1))
  const dust: Particle[] = []
  const count = Math.min(240, Math.ceil(7200 / stars.length))
  for (const a of stars) {
    for (let j = 0; j < count; j++) {
      const angle = rand() * Math.PI * 2,
        d = rand() ** 1.3 * (j % 5 ? 43 : 83),
        w = rand()
      dust.push(
        project(
          a.x + Math.sin(angle) * d,
          a.y + Math.cos(angle) * d,
          w < 0.2 ? '#e0f5f1' : a.color,
          0.65 + rand() ** 4 * 1.3,
          0.2 + rand() * 0.55,
        ),
      )
    }
  }
  // A sparse shell continues behind the clusters and traces the limb as the sphere rotates.
  for (let j = 0; j < 4300; j++) {
    const t = j * 2.399963,
      v = (j + 0.5) / 2150 - 1,
      ring = Math.sqrt(1 - v * v)
    dust.push({
      x: rand() * scene.w,
      y: rand() * scene.h,
      u: Math.sin(t) * ring,
      v,
      z: Math.cos(t) * ring,
      color: '#9ed9cf',
      radius: 0.5 + rand() ** 3 * 1.05,
      alpha: 0.15 + rand() * 0.5,
    })
  }
  dust.sort((a, b) => a.color.localeCompare(b.color))
  const index = new Map(scene.stars.map((s, i) => [s, i]))
  return { stars, dust, index }
}

type Props = {
  scene: Scene
  camera: Camera
  unit: number
  connections: boolean
  playing: boolean
  reverse: boolean
  highlight: Star
  globe: boolean
  rotation: { yaw: number; pitch: number; until: number }
  hot?: Star
  inspecting: boolean
}
export function TraceField({
  scene,
  camera,
  unit,
  connections,
  playing,
  reverse,
  highlight,
  globe,
  rotation,
  hot,
  inspecting,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const focus = useRef({ highlight, hot })
  const refresh = useRef<(() => void) | null>(null)
  const [visible, setVisible] = useState(true)
  useLayoutEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  // Pointer changes must not restart the projection loop or reset its clock.
  useLayoutEffect(() => {
    focus.current = { highlight, hot }
    refresh.current?.()
  }, [highlight, hot])
  const { stars, dust, index } = useMemo(() => clouds(scene), [scene])
  const links = useMemo(() => (connections ? relations(scene.stars) : []), [scene, connections])
  const animation = useRef({ angle: 0, mix: Number(globe), time: 0 })
  const scale = camera.k * unit
  useLayoutEffect(() => {
    if (!visible) return
    const canvas = ref.current!,
      root = canvas.parentElement!
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const dpr = Math.min(devicePixelRatio, 2)
    function layer(el: HTMLCanvasElement) {
      if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr)
      if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr)
      const context = el.getContext('2d')!
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.lineWidth = 0.7
      return context
    }
    const ctx = layer(canvas)
    const fx = layer(overlay.current!)
    fx.globalCompositeOperation = 'lighter'
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.tg-order'))
    const cx = camera.x + (scene.w * scale) / 2,
      cy = camera.y + (scene.h * scale) / 2
    const radius = Math.min(w, h) * 0.46 * camera.k
    const state = animation.current,
      zoom = Math.sqrt(camera.k)
    const run = playing && !inspecting
    let previousMix = -1,
      previousAngle = NaN
    let points: (Point & { z: number })[] = []
    let tip: HTMLElement | null = null
    function positionTip() {
      if (!previousMix || !focus.current.hot) return
      const i = index.get(focus.current.hot)
      if (i == null || !points[i]) return
      if (!tip?.isConnected) tip = root.querySelector<HTMLElement>('.tg-tooltip')
      if (tip) {
        const { x, y } = points[i]
        tip.style.left = Math.max(134, Math.min(w - 134, x)) + 'px'
        tip.style.top = (y > 105 ? y - 99 : y + 32) + 'px'
      }
    }
    const cp = Math.cos(rotation.pitch),
      sp = Math.sin(rotation.pitch)
    let frame = 0,
      last = 0
    const draw = (now: number) => {
      const dt = last ? Math.min(60, now - last) : 0
      last = now
      const { highlight, hot } = focus.current
      const selected = index.get(highlight)
      state.mix = run ? Math.max(0, Math.min(1, state.mix + ((globe ? 1 : -1) * dt) / 810)) : Number(globe)
      const t = state.mix * state.mix * (3 - 2 * state.mix)
      if (run) {
        state.time += dt * (reverse ? -1 : 1)
        if (globe && !hot && camera.k <= 1.05 && now > rotation.until) state.angle += dt * 0.000165 * t
      }
      const a = state.angle + rotation.yaw,
        cs = Math.cos(a),
        sn = Math.sin(a)
      // Reuse the particle layer while the view is stationary. Only the highlights and
      // moving dots need updating between frames, even with all relationship lines enabled.
      const repaint = previousMix !== t || previousAngle !== a
      if (repaint) {
        previousMix = t
        previousAngle = a
        ctx.clearRect(0, 0, w, h)
        ctx.globalCompositeOperation = 'source-over'
        if (t > 0) {
          ctx.globalAlpha = t
          const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.13)
          grad.addColorStop(0, '#010d12')
          grad.addColorStop(0.75, '#03161b')
          grad.addColorStop(0.86, '#08282b')
          grad.addColorStop(0.881, '#10383a')
          grad.addColorStop(0.885, '#427474')
          grad.addColorStop(0.887, '#23545740')
          grad.addColorStop(1, '#0f494900')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, w, h)
        }
        ctx.globalCompositeOperation = 'lighter'
        // Project both the particle and its corresponding accessible button through the same rotation.
        let x = 0,
          y = 0,
          z = 0
        function position(p: Particle) {
          const u = p.u * cs + p.z * sn,
            depth = p.z * cs - p.u * sn
          z = depth * cp - p.v * sp
          x = (camera.x + p.x * scale) * (1 - t) + (cx + u * radius) * t
          y = (camera.y + p.y * scale) * (1 - t) + (cy + (p.v * cp + depth * sp) * radius) * t
        }
        points = stars.map((p, i) => {
          position(p)
          const node = nodes[i]
          const front = z > 0
          const opacity = front ? 1 : 0.1
          node.style.translate = t
            ? x - p.x * scale - camera.x + 'px ' + (y - p.y * scale - camera.y) + 'px'
            : ''
          node.style.setProperty('--visibility', String(1 - t + t * opacity))
          node.style.setProperty('--hit', t > 0.7 && !front ? 'none' : '')
          node.style.setProperty('--level', t ? String(2 + Math.round((z + 1) * 4)) : '')
          if (t) {
            node.style.setProperty('--depth', String(1 - t + t * (0.42 + 0.38 * Math.max(0, z))))
            node.style.setProperty('--number', z > 0.48 ? '1' : '0')
          }
          if (x > -100 && x < w + 100 && y > -100 && y < h + 100) {
            const r = (38 - 8 * t) * zoom
            const halo = ctx.createRadialGradient(x, y, 0, x, y, r)
            halo.addColorStop(0, p.color + '56')
            halo.addColorStop(0.33, p.color + '14')
            halo.addColorStop(1, p.color + '00')
            ctx.fillStyle = halo
            ctx.globalAlpha = (1 - t + t * opacity) * 0.61
            ctx.fillRect(x - r, y - r, r * 2, r * 2)
          }
          return { x, y, z }
        })
        let color = ''
        for (const p of dust) {
          position(p)
          if (x < 0 || x > w || y < 0 || y > h) continue
          if (color !== p.color) {
            color = p.color
            ctx.fillStyle = color
          }
          const light = z < 0 ? 0.055 : 0.68 + z * 0.32
          ctx.globalAlpha = p.alpha * ((1 - t) * 0.65 + t * light)
          const r = p.radius * zoom * (0.88 + 0.15 * t)
          ctx.fillRect(x - r / 2, y - r / 2, r, r)
        }
      }
      fx.clearRect(0, 0, w, h)
      if (selected != null) {
        const { x, y } = points[selected]
        const r = 54 * zoom
        const halo = fx.createRadialGradient(x, y, 0, x, y, r)
        halo.addColorStop(0, highlight.group.color + '40')
        halo.addColorStop(0.33, highlight.group.color + '20')
        halo.addColorStop(1, highlight.group.color + '00')
        fx.globalAlpha = 1
        fx.fillStyle = halo
        fx.fillRect(x - r, y - r, 2 * r, 2 * r)
      }
      if (repaint) positionTip()
      function arc(start: Point, end: Point, color: string, opacity: number, seed: number, boost: number) {
        if (!repaint && !boost && seed < 0.45) return
        const dx = end.x - start.x,
          dy = end.y - start.y
        const bend = 0.18 * (1 - t) + 0.06
        const mx = start.x + dx / 2 + dy * bend,
          my = start.y + dy / 2 - dx * bend
        function stroke(layer: CanvasRenderingContext2D, strength: number) {
          layer.beginPath()
          layer.moveTo(start.x, start.y)
          layer.quadraticCurveTo(mx, my, end.x, end.y)
          layer.strokeStyle = color
          layer.globalAlpha = strength
          layer.stroke()
        }
        if (repaint) stroke(ctx, opacity)
        if (boost) stroke(fx, boost)
        if (seed < 0.45) return
        const f = (((seed + state.time / 4800) % 1) + 1) % 1,
          g = 1 - f
        fx.globalAlpha = Math.min(1, (opacity + boost) * 3)
        fx.fillStyle = color
        fx.fillRect(
          g * g * start.x + 2 * f * g * mx + f * f * end.x,
          g * g * start.y + 2 * f * g * my + f * f * end.y,
          2,
          2,
        )
      }
      if (t < 1)
        scene.stars.forEach((s, i) => {
          const g = s.group
          arc(
            { x: camera.x + g.x * scale, y: camera.y + g.y * scale },
            points[i],
            g.color,
            (1 - t) * 0.19,
            s.seed,
            i === selected ? (1 - t) * 0.44 : 0,
          )
        })
      for (const { a, b } of links) {
        const p = points[index.get(a)!],
          q = points[index.get(b)!]
        const focus = highlight === a || highlight === b
        if (t > 0.8 && (p.z < 0 || q.z < 0)) continue
        arc(p, q, a.group.color, 0.14, a.seed, focus ? 0.46 : 0)
      }
      if (run) frame = requestAnimationFrame(draw)
    }
    draw(performance.now())
    refresh.current = () => {
      if (!run) draw(performance.now())
      else positionTip()
    }
    return () => {
      refresh.current = null
      cancelAnimationFrame(frame)
    }
  }, [
    scene,
    stars,
    dust,
    index,
    links,
    scale,
    camera.x,
    camera.y,
    camera.k,
    globe,
    rotation,
    visible,
    inspecting,
    playing,
    reverse,
  ])
  return (
    <>
      <canvas ref={ref} className="tg-cloud" aria-hidden />
      <canvas ref={overlay} className="tg-effects" aria-hidden />
    </>
  )
}
