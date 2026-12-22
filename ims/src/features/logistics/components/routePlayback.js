import { loadStreetCurves } from '../../analysis/components/useStreetCurves'
import { points } from '../domain/roadNetwork.js'
import { nextZoom } from '../../analysis/components/DetailMap'
import { icon } from '../../../components/operations/ui.js'

// A simulated clock per in-transit batch keeps the marker moving across view changes.
// Seeking a previous position changes only the map, never the live telemetry or business state.
const started = new Map()

export function setupMap(root) {
  const { trip: batchId, mode, minutes } = root.dataset
  const canvas = root.querySelector('.lg-canvas')
  const plane = canvas.querySelector('.lg-plane')
  const line = plane.querySelector('.lg-road')
  const trail = plane.querySelector('.lg-trail')
  const truck = plane.querySelector('.lg-truck')
  const slider = root.querySelector('input[type=range]')
  const button = root.querySelector('[data-play]')
  const output = root.querySelector('output')
  let distance = line.getTotalLength()
  const live = mode === '实时'
  const seed = +slider.value
  let frame = 0
  let timer = 0
  let position = seed
  let latest = seed
  let following = live
  let visibility

  const centerTruck = () => {
    canvas.scrollLeft = truck.offsetLeft - canvas.clientWidth / 2
    canvas.scrollTop = truck.offsetTop - canvas.clientHeight / 2
  }
  const show = (n) => {
    position = Math.max(0, Math.min(live ? latest : 100, n))
    const p = line.getPointAtLength((distance * position) / 100)
    const box = line.ownerSVGElement.viewBox.baseVal
    truck.style.left = (p.x / box.width) * 100 + '%'
    truck.style.top = ((p.y - box.y) / box.height) * 100 + '%'
    trail.setAttribute('stroke-dasharray', position + ' 100')
    slider.value = position
    output.textContent = (live ? Math.floor(position) : Math.round(position)) + '%'
    slider.setAttribute('aria-valuetext', output.textContent)
    // A route segment can leave the viewport on narrow screens and after zooming.
    const x = truck.offsetLeft - canvas.scrollLeft
    const y = truck.offsetTop - canvas.scrollTop
    if (x < 30 || y < 30 || x > canvas.clientWidth - 56 || y > canvas.clientHeight - 30) centerTruck()
  }
  function pause() {
    following = false
    cancelAnimationFrame(frame)
    frame = 0
    button.innerHTML = icon(live ? 'Crosshair' : 'Play', 15) + (live ? '回到实时' : mode)
    button.title = live ? '恢复实时跟随' : mode
  }
  slider.oninput = () => {
    pause()
    show(+slider.value)
    centerTruck()
  }

  if (live) {
    const scene = root.closest('.lg-work')
    const targets = '.lg-focus, [data-batch="' + CSS.escape(batchId) + '"]'
    const refresh = () => {
      if (!root.isConnected) return
      if (!started.has(batchId)) started.set(batchId, performance.now())
      const elapsed = performance.now() - started.get(batchId)
      latest = Math.min(100, seed + elapsed / (Math.max(1, minutes) * 600))
      const progress = Math.floor(latest)
      const left = Math.ceil((minutes * (100 - latest)) / 100)
      for (const target of scene.querySelectorAll(targets)) {
        const value = target.querySelector('[data-live-progress]')
        const eta = target.querySelector('[data-live-eta]')
        const meter = target.querySelector('[data-live-meter]')
        if (value) value.textContent = progress + '%'
        if (eta) eta.textContent = left ? '约 ' + left + ' 分钟' : '0 分钟'
        if (meter) meter.value = progress
      }
      if (following) show(latest)
      if (latest < 100) timer = setTimeout(refresh, 1000)
    }
    const follow = () => {
      following = true
      button.innerHTML = icon('Pause', 15) + '实时'
      button.title = '暂停实时跟随'
      show(latest)
      centerTruck()
    }
    button.onclick = () => (following ? pause() : follow())
    // The route and task list display the same progress. Catch up when either returns to view.
    if (typeof IntersectionObserver === 'undefined') refresh()
    else {
      visibility = new IntersectionObserver(([entry]) => {
        clearTimeout(timer)
        if (entry.isIntersecting) refresh()
      })
      visibility.observe(scene)
    }
    follow()
  } else {
    button.onclick = () => {
      if (frame) return pause()
      if (position >= 100) show(0)
      const t0 = performance.now() - position * 110
      const tick = (t) => {
        if (!root.isConnected) return
        show((t - t0) / 110)
        if (position >= 100) pause()
        else frame = requestAnimationFrame(tick)
      }
      button.title = '暂停' + mode
      button.innerHTML = icon('Pause', 15) + button.title
      frame = requestAnimationFrame(tick)
    }
    show(position)
    centerTruck()
  }

  const city = !!plane.closest('.dg-base')
  if (city && plane.dataset.via) {
    loadStreetCurves()
      .then((trace) => {
        if (!root.isConnected) return
        const path = trace(plane.dataset.via.split(',').map((id) => points[Number(id)])).join(' ')
        for (const polyline of plane.querySelectorAll('polyline')) polyline.setAttribute('points', path)
        distance = line.getTotalLength()
        show(position)
      })
      .catch(() => {
        /* Keep the original polyline when a preview omits optional curves. */
      })
  }
  const viewport = new ResizeObserver(centerTruck)
  viewport.observe(canvas)
  let zoom = 1
  for (const control of root.querySelectorAll('[data-zoom]')) {
    control.onclick = () => {
      const factor = +control.dataset.zoom
      zoom = factor ? (city ? nextZoom(zoom, factor) : Math.max(1, Math.min(2.5, zoom + factor))) : 1
      plane.style.setProperty('--lg-zoom', String(zoom))
      plane.style.width = zoom * 100 + '%'
      plane.style.height = city && zoom > 1 ? 'auto' : zoom * 100 + '%'
      centerTruck()
    }
  }
  return () => {
    viewport.disconnect()
    visibility?.disconnect()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
  }
}
