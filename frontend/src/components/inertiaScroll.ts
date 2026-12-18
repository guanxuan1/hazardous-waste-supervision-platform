// Smooth wheel momentum for document scrolling. Discrete mouse-wheel steps are turned
// into velocity and then eased with rAF, so the page keeps gliding briefly after the
// mouse stops. Native trackpad momentum and nested scrollers are left untouched.
const settings = {
  // Fraction of velocity retained after 16ms. Lower values settle sooner.
  retention: 0.935,
  // Stop when the remaining movement is below half a CSS pixel per frame.
  epsilon: 0.5,
  maxVelocity: 42,
  minVelocity: 1,
  // A trackpad produces many small deltas; a mouse wheel usually moves 40px or more.
  discreteDelta: 30,
  interval: 110,
  glideMs: 420,
}

let glide: { velocity: number; frame: number; time: number; start: number } | undefined

function htmlOverflowHidden() {
  return getComputedStyle(document.documentElement).overflowY === 'hidden'
}

function targetOf(event: WheelEvent): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false
  if (document.querySelector('dialog[open], [inert]')) return false
  if (event.deltaMode !== 0 || event.deltaX !== 0 || !event.deltaY) return false
  const html = document.documentElement
  if (htmlOverflowHidden() || html.scrollHeight <= innerHeight + 1) return false
  let node = event.target instanceof Element ? event.target : null
  while (node && node !== html && node !== document.body) {
    if (node.closest('[data-inert-scroll], [inert]')) return false
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'hidden' || overflow === 'clip') return false
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return false
    node = node.parentElement
  }
  return true
}

function maxScroll() {
  return Math.max(0, document.documentElement.scrollHeight - innerHeight)
}

function position() {
  return scrollY
}

function settle(next: number) {
  window.scrollTo(0, next)
}

function stop() {
  if (!glide) return
  cancelAnimationFrame(glide.frame)
  glide = undefined
}

function run(motion: { velocity: number; frame: number; time: number; start: number }) {
  function frame(now: number) {
    if (glide !== motion) return
    if (document.querySelector('dialog[open], [inert]') || document.documentElement.inert) {
      glide = undefined
      return
    }
    if (now - motion.start >= settings.glideMs) {
      glide = undefined
      return
    }
    const elapsed = Math.min(64, Math.max(1, now - motion.time))
    motion.time = now
    const factor = Math.pow(settings.retention, elapsed / 16)
    const before = position()
    const limit = maxScroll()
    if (htmlOverflowHidden()) {
      glide = undefined
      return
    }
    const next = Math.max(0, Math.min(limit, before + motion.velocity * (elapsed / 16)))
    settle(next)
    motion.velocity *= factor
    if (Math.abs(motion.velocity) > settings.epsilon && before !== next) {
      motion.frame = requestAnimationFrame(frame)
    } else {
      glide = undefined
    }
  }
  motion.frame = requestAnimationFrame(frame)
}

export function startInertiaScroll() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}
  let lastWheel = 0

  function wheel(event: WheelEvent) {
    const canGlide = targetOf(event)
    if (!canGlide) return
    const now = performance.now()
    const delta = event.deltaY
    // A continuous low-delta stream is a trackpad already supplying its own easing.
    const trackpad = Math.abs(delta) < settings.discreteDelta && lastWheel && now - lastWheel < settings.interval
    lastWheel = now
    if (trackpad) return
    const coasting = glide
    // A wheel gesture in the same direction restarts the glide; a reverse gesture
    // brakes it immediately, which is how a touch screen responds to a finger swipe.
    const carry = coasting && Math.sign(delta) === Math.sign(coasting.velocity) ? coasting.velocity * 0.6 : 0
    const velocity = Math.max(-settings.maxVelocity, Math.min(settings.maxVelocity, delta + carry))
    stop()
    if (Math.abs(velocity) < settings.minVelocity) return
    const started = performance.now()
    glide = { velocity, frame: 0, time: started, start: started }
    event.preventDefault()
    run(glide)
  }

  window.addEventListener('wheel', wheel, { passive: false, capture: true })
  return () => {
    window.removeEventListener('wheel', wheel, true)
    stop()
  }
}
