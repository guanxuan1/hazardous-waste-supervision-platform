// Gallery, crystal materials and fluid compositing adapted from the supplied Active-Theory project.
import * as T from 'three'
import { geometry, texture, clamp, smooth, follow, target, tint } from './common.js'
import { effects } from './effects.js'
import { createOpening } from './opening.js'
import { createGallery } from './gallery.js'

export async function mount(canvas, items, initial, chapter, signal) {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  if (!context) return
  const [spine, chain, flower] = await Promise.all([
    geometry('spine'),
    geometry('chainlink'),
    geometry('flower'),
    document.fonts.load('400 24px NB'),
  ])
  if (signal.aborted) return
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.outputColorSpace = T.LinearSRGBColorSpace
  const assets = {
    spine,
    chain,
    flower,
    normal: texture('/assets/active/damaged_road_normal.png', true),
    env: texture('/assets/active/pano-ATv6-1700435330543.jpg'),
    matcap: texture('/assets/active/matcap-test.jpg'),
    orb: texture('/assets/active/matcap3.png'),
  }
  const compact = matchMedia('(pointer:coarse)').matches
  const frame = target(),
    prior = target(),
    opening = createOpening(renderer, assets, compact),
    fx = effects(renderer, assets.normal),
    gallery = createGallery(renderer, assets, items, compact)
  const point = new T.Vector2(),
    colors = items.map((item) => tint(item.color))
  const state = {
    aspect: 1,
    time: 0,
    delta: 0,
    velocity: 0,
    chapter,
    spin: 0,
    work: 1,
    workProgress: 0,
    hover: -1,
    position: initial,
    mouse: new T.Vector2(),
    tint: colors[0].clone(),
  }
  let arrival = chapter,
    departure = chapter,
    elapsed = 0,
    duration = 0,
    spin = 0
  let dest = initial,
    last = performance.now(),
    animation,
    over = false
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth),
      height = Math.max(1, canvas.clientHeight)
    const density = Math.min(
      devicePixelRatio,
      1.5,
      Math.sqrt((compact ? 780000 : 1550000) / (width * height)),
    )
    const w = Math.round(width * density),
      h = Math.round(height * density)
    state.height = height
    state.aspect = w / h
    renderer.setSize(w, h, false)
    frame.setSize(w, h)
    prior.setSize(w, h)
    fx.resize(w, h)
    gallery.resize(w, h, state.aspect < 0.93)
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  function draw(now) {
    // Keep a single loop. React may remove a closing dialog before its toggle event bubbles.
    // A low refresh rate behind modals keeps controls responsive without losing the next frame.
    const modal = !!document.querySelector('dialog[open]')
    const active =
      elapsed < duration ||
      Math.abs(state.position - dest) > 0.001 ||
      state.mouse.distanceToSquared(point) > 0.00001
    if (now - last < (modal ? 80 : active ? 14 : 30)) {
      animation = requestAnimationFrame(draw)
      return
    }
    const dt = clamp((now - last) * 0.001, 0.001, 0.1)
    elapsed = Math.min(duration, elapsed + dt)
    state.chapter = duration ? T.MathUtils.lerp(departure, arrival, smooth(0, duration, elapsed)) : arrival
    state.work = smooth(1.14, 1.9, state.chapter)
    state.spin += (spin - state.spin) * follow(0.17, dt)
    last = now
    state.delta = dt
    state.time += dt
    const diff = dest - state.position
    state.position += Math.abs(diff) < 0.0001 ? diff : diff * follow(0.141, dt)
    state.velocity += (clamp(diff, -1, 1) - state.velocity) * follow(0.14, dt)
    state.mouse.lerp(point, follow(0.09, dt))
    state.hover = over && !modal && state.work === 1 ? gallery.pick(point) : -1
    const x = state.position / items.length
    state.workProgress = 0.5 - 0.4 * Math.cos(2 * Math.PI * x)
    state.tint.lerp(
      colors[((Math.round(state.position) % items.length) + items.length) % items.length],
      follow(0.11, dt),
    )
    fx.update(state)
    if (state.work === 0) {
      opening.render(frame, state)
    } else {
      if (state.work < 1) opening.render(prior, state)
      gallery.render(frame, state)
    }
    fx.draw(frame.texture, state, state.work > 0 && state.work < 1 ? prior.texture : null)
    canvas.style.cursor = state.hover >= 0 ? 'pointer' : 'grab'
    animation = requestAnimationFrame(draw)
  }
  function pick(x, y) {
    const bounds = canvas.getBoundingClientRect()
    point.set(((x - bounds.left) / bounds.width) * 2 - 1, 1 - ((y - bounds.top) / bounds.height) * 2)
    return state.work > 0.45 ? gallery.pick(point) : -1
  }
  canvas.addEventListener(
    'pointermove',
    (event) => {
      over = event.pointerType === 'mouse'
      if (over)
        point.set((event.clientX / canvas.clientWidth) * 2 - 1, 1 - (event.clientY / canvas.clientHeight) * 2)
    },
    { signal },
  )
  canvas.addEventListener(
    'pointerleave',
    () => {
      over = false
      point.set(0, 0)
    },
    { signal },
  )
  draw(last + 32)
  return {
    pick,
    move(value, immediate = false) {
      dest = value
      if (immediate) state.position = dest
    },
    chapter(value, immediate = false) {
      departure = state.chapter
      arrival = value
      elapsed = 0
      duration = immediate ? 0 : arrival === 0 || departure < 1 ? 1.42 : 0.9
      if (immediate) state.chapter = value
      spin = 0
    },
    spin(radians) {
      spin += radians
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(animation)
      opening.dispose()
      prior.dispose()
      gallery.dispose()
      fx.dispose()
      frame.dispose()
      for (const resource of Object.values(assets)) resource.dispose()
      renderer.dispose()
    },
  }
}
