import { icon } from '../../../components/operations/ui.js'

export function setupMap() {
  const root = document.querySelector('.lg-map')
  if (!root) return
  const canvas = root.querySelector('.lg-canvas'),
    plane = canvas.querySelector('.lg-plane')
  const line = plane.querySelector('.lg-road'),
    truck = plane.querySelector('.lg-truck')
  const slider = root.querySelector('input[type=range]'),
    button = root.querySelector('[data-play]')
  let frame = 0,
    position = +slider.value
  const show = (n) => {
    position = Math.min(100, n)
    const p = line.getPointAtLength((line.getTotalLength() * position) / 100)
    truck.style.left = (p.x / 780) * 100 + '%'
    truck.style.top = ((p.y - 82) / 265.2) * 100 + '%'
    slider.value = position
    root.querySelector('output').textContent = Math.round(position) + '%'
  }
  const stop = () => {
    cancelAnimationFrame(frame)
    frame = 0
    button.innerHTML = icon('Play', 15) + '轨迹回放'
  }
  slider.oninput = () => {
    stop()
    show(+slider.value)
  }
  button.onclick = () => {
    if (frame) return stop()
    if (position >= 100) show(0)
    const t0 = performance.now() - position * 110
    const tick = (t) => {
      if (!root.isConnected) return
      show((t - t0) / 110)
      if (position >= 100) stop()
      else frame = requestAnimationFrame(tick)
    }
    button.innerHTML = icon('Pause', 15) + '暂停回放'
    frame = requestAnimationFrame(tick)
  }
  show(position)
  canvas.scrollLeft = truck.offsetLeft - canvas.clientWidth / 2
  let zoom = 1
  for (const control of root.querySelectorAll('[data-zoom]')) {
    control.onclick = () => {
      const factor = +control.dataset.zoom
      zoom = factor ? Math.max(1, Math.min(2.5, zoom + factor)) : 1
      plane.style.width = zoom * 100 + '%'
      plane.style.height = zoom * 100 + '%'
      canvas.scrollLeft = truck.offsetLeft - canvas.clientWidth / 2
      canvas.scrollTop = truck.offsetTop - canvas.clientHeight / 2
    }
  }
}
