import type { archives } from './archives'

// Only decorative copies are decoded. Accessible link names stay constant.
export function decodeTitle(node: HTMLElement, title: string, delay = 0) {
  const symbols = '36<>+~|#%/[]'
  const start = performance.now() + delay
  let frame = 0
  let step = -1
  function draw(time: number) {
    if (!node.isConnected) return
    const next = Math.floor((time - start) / 34)
    if (next !== step && next >= 0) {
      step = next
      const done = Math.max(0, Math.floor((step - 2) * title.length / 8))
      if (done >= title.length) {
        node.textContent = title
        return
      }
      const code = document.createElement('span')
      code.className = 'archive-code'
      code.textContent = Array.from({ length: Math.min(5, (title.length - done) * 2) },
        (_, i) => symbols[(step * 7 + i * 5) % symbols.length]).join('')
      node.replaceChildren(title.slice(0, done), code)
    }
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(frame)
    node.textContent = title
  }
}

// The cover must survive the route change, including the record view that unmounts the gallery.
export function flyToArchive(link: HTMLAnchorElement, item: typeof archives[number], select: () => void) {
  if (document.querySelector('.archive-flight')) return
  const gallery = link.closest<HTMLElement>('.archive-gallery')!
  const rect = link.getBoundingClientRect()
  const from = location.hash
  const layer = document.createElement('div')
  layer.className = 'archive-flight'
  layer.setAttribute('aria-hidden', 'true')
  const cover = document.createElement('div')
  cover.className = 'archive-flying-cover'
  cover.style.background = getComputedStyle(link.querySelector('.archive-photo')!).background
  const title = document.createElement('div')
  title.className = 'archive-flight-title'
  const summary = document.createElement('p')
  summary.textContent = item.summary
  const name = document.createElement('span')
  title.append(name, summary)
  layer.append(cover, link.querySelector('.archive-data')!.cloneNode(true), title)
  gallery.dataset.opening = 'true'
  document.body.append(layer)
  decodeTitle(name, item.title, 450)
  const landing = cover.getBoundingClientRect()
  const origin = `translate(${rect.x - landing.x}px, ${rect.y - landing.y}px) scale(${rect.width / landing.width}, ${rect.height / landing.height})`
  cover.animate([{ transform: origin }, { transform: 'none' }],
    { duration: 715, delay: 145, fill: 'backwards', easing: 'cubic-bezier(.72,0,.13,1)' })

  const navigate = window.setTimeout(() => {
    if (location.hash !== from || !link.isConnected) return clear()
    select()
    location.hash = item.href
  }, 360)
  const finish = window.setTimeout(clear, 1450)
  function clear() {
    clearTimeout(navigate)
    clearTimeout(finish)
    window.removeEventListener('hashchange', changed)
    delete gallery.dataset.opening
    layer.remove()
  }
  function changed() {
    if (location.hash !== item.href) clear()
  }
  window.addEventListener('hashchange', changed)
}
