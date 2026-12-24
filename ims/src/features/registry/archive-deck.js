import { esc, icon } from '../../components/operations/controls.js'
import { deck } from '../shared/record-cards.js'
import { wrap } from './archives'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import './archive-deck.css'
import './record-visuals.css'

let sequence = 0

// Chart positions and card positions always use the same filtered page.
function siteIndex(rows, rules, page) {
  const { limit } = liquidLevelRule(rules)
  return `<div class="site-index" role="group" aria-label="按液位定位${page === 'storage' ? '暂存设施' : '产废点'}">${rows.map(row => {
    const alert = row.level >= limit
    const label = esc((page === 'storage' ? row.storage : row.name) + ' · ' + row.level + '%' + (alert ? ' · 液位预警' : ''))
    const level = Math.min(100, Math.max(0, Number(row.level) || 0))
    return `<button type="button" title="${label}" aria-label="${label}" data-alert="${alert}">
      <i style="height:${level}%"></i></button>`
  }).join('')}</div>`
}

function recordIndex(rows, { page, data }) {
  if (page === 'sites' || page === 'storage') return siteIndex(rows, data.rules, page)
  return `<div class="record-index" role="group" aria-label="按名称定位档案">${rows.map(row => {
    const label = esc((page === 'labs' ? row.site : row.name) + ' · ' + row.status)
    return `<button type="button" aria-label="${label}"></button>`
  }).join('')}</div>`
}

export function archiveDeck(context, label, glyph, card) {
  const base = deck(context, label, glyph, card)
  if (context.feature !== 'registry') return base
  return {
    ...base,
    carouselSize: 36,
    carousel(part, all) {
      const id = 'archive-deck-' + ++sequence
      queueMicrotask(() => {
        const host = document.getElementById(id)
        if (host) mount(host)
      })
      return `<div class="archive-deck lg-visual" role="region" aria-roledescription="轮播图" aria-label="${label}" id="${id}">
        ${base.render(part, all)}
        <div class="archive-paging" ${part.length === 1 ? 'hidden' : ''}>
          <button type="button" aria-label="上一条">${icon('ArrowRight')}</button>
          ${part.length > 1 ? recordIndex(part, context) : ''}
          <output aria-live="polite"></output>
          <button type="button" aria-label="下一条">${icon('ArrowRight')}</button>
          <button type="button" class="archive-toggle"></button>
        </div>
      </div>`
    },
  }
}

function mount(host) {
  const track = host.querySelector('.record-deck')
  const cards = Array.from(track.children)
  const count = cards.length
  const output = host.querySelector('output')
  const [prev, next] = host.querySelectorAll('.archive-paging > button')
  const bars = host.querySelectorAll('.archive-paging div button')
  let index = 0
  function show(step) {
    index = wrap(index + step, count)
    cards.forEach((card, i) => {
      const slot = wrap(i - index, count)
      const distance = slot > count / 2 ? slot - count : slot
      const depth = Math.abs(distance)
      if (bars[i]) {
        bars[i].setAttribute('aria-pressed', String(i === index))
        bars[i].tabIndex = i === index ? 0 : -1
      }
      card.inert = depth > 2
      card.dataset.distance = distance
      card.style.setProperty('--slot', Math.max(-3, Math.min(distance, 3)))
      card.style.setProperty('--depth', Math.min(depth, 3))
      card.style.zIndex = 3 - depth
      for (const action of card.querySelectorAll('a, button')) action.tabIndex = depth ? -1 : 0
    })
    output.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0')
    const name = document.createElement('span')
    name.className = 'archive-sr'
    name.textContent = cards[index].querySelector('h3').textContent
    output.append(name)
  }
  show(0)
  if (count === 1) return
  const toggle = host.querySelector('.archive-toggle')
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  let since
  function updatePlayback() {
    toggle.textContent = paused ? '▶' : 'Ⅱ'
    toggle.title = paused ? '开始自动轮播' : '暂停自动轮播'
    toggle.setAttribute('aria-label', toggle.title)
    output.setAttribute('aria-live', paused ? 'polite' : 'off')
    since = performance.now()
  }
  toggle.onclick = () => {
    paused = !paused
    updatePlayback()
  }
  updatePlayback()
  const timer = setInterval(() => {
    if (!host.isConnected) return clearInterval(timer)
    const now = performance.now()
    if (paused || document.hidden || !host.getClientRects().length ||
        document.querySelector('dialog[open]') || pointer !== null ||
        host.querySelector(':focus-visible:not(.archive-toggle)')) {
      since = now
    } else if (now - since >= 3000) {
      show(1)
      since = now
    }
  }, 250)
  track.tabIndex = 0
  track.setAttribute('aria-label', '使用左右方向键浏览档案')
  bars.forEach((bar, i) => {
    bar.onclick = () => show(i - index)
  })
  prev.onclick = () => show(-1)
  next.onclick = () => show(1)
  host.onkeydown = event => {
    if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return
    event.preventDefault()
    if (track.contains(event.target)) track.focus({ preventScroll: true })
    show(event.key === 'ArrowRight' ? 1 : -1)
    if (event.target.closest('.site-index, .record-index')) bars[index].focus({ preventScroll: true })
  }
  // Let every action in the focused card keep its original permission and click handler.
  let start = 0
  let pointer = null
  let moved = false
  track.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    start = event.clientX
    pointer = event.pointerId
    moved = false
  }
  track.onpointermove = event => {
    if (event.pointerId !== pointer || !event.buttons || Math.abs(start - event.clientX) < 8) return
    moved = true
    track.setPointerCapture(pointer)
    track.style.setProperty('--offset', Math.max(-140, Math.min(140, event.clientX - start)) + 'px')
  }
  track.onpointerup = event => {
    if (event.pointerId !== pointer) return
    if (Math.abs(start - event.clientX) > 32) show(Math.sign(start - event.clientX))
    pointer = null
    track.style.removeProperty('--offset')
  }
  track.onpointerleave = event => {
    if (event.pointerId === pointer && !track.hasPointerCapture(pointer)) pointer = null
  }
  track.onpointercancel = track.onlostpointercapture = event => {
    if (event.pointerId !== pointer) return
    pointer = null
    track.style.removeProperty('--offset')
  }
  track.addEventListener('click', event => {
    const target = event.target.closest('.record-card')
    const distance = Number(target?.dataset.distance)
    if (!distance && !(moved && event.detail)) return
    event.preventDefault()
    event.stopPropagation()
    if (distance && !moved) show(distance)
  }, true)
  let lastWheel = -Infinity
  track.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaY) >= Math.abs(event.deltaX)) return
    event.preventDefault()
    if (event.timeStamp - lastWheel < 350 || Math.abs(event.deltaX) < 4) return
    lastWheel = event.timeStamp
    show(Math.sign(event.deltaX))
  }, { passive: false })
}
