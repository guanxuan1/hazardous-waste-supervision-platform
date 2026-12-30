import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { systemLogo, systemName } from '../../../components/brand'
import { Icon } from '../../../components/Icon'
import { ImsLink, usePortalNavigation } from '../../../components/layout/ImsLink'
import { imsHref, modules, numberLabel } from '../content/catalog'
import type { Scene } from '../scene/mount'
import './facility.css'
import { Opening } from './Opening'

const count = modules.length
const wrap = (value: number) => ((value % count) + count) % count
const home = 0,
  about = 1,
  gallery = 2
function initialChapter() {
  if (location.hash === '#about') return about
  if (location.hash === '#modules' || location.hash.startsWith('#modules/')) return gallery
  return home
}
function initial() {
  const hash = location.hash
    .replace(/^#modules\/booking$/, '#modules/dispatch')
    .replace(/^#modules\/receive$/, '#modules/water')
  const i = modules.findIndex((item) => hash === '#modules/' + item.route)
  return Math.max(0, i)
}

export function FacilityScene() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene | undefined>(undefined)
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const [rendered, setRendered] = useState(false)
  const [chapter, setChapter] = useState(initialChapter)
  const stage = useRef(chapter)
  const first = useRef(chapter === home && !location.hash)
  const [index, setIndex] = useState(initial)
  const position = useRef(index)
  const navigate = usePortalNavigation()
  const current = modules[index]

  function select(next: number, instant = false) {
    if (stage.current === next) return
    first.current = false
    stage.current = next
    setChapter(next)
    scene.current?.chapter(next, instant)
    const hash =
      next === home ? '#top' : next === about ? '#about' : '#modules/' + modules[wrap(position.current)].route
    history.replaceState(history.state, '', hash)
  }
  function step(delta: number) {
    if (stage.current < gallery) {
      select(Math.max(home, stage.current + delta))
    } else if (delta < 0 && wrap(position.current) === 0) {
      select(about)
    } else move(delta)
  }
  function move(delta: number) {
    position.current += delta
    scene.current?.move(position.current)
    const next = wrap(position.current)
    setIndex(next)
    history.replaceState(history.state, '', '#modules/' + modules[next].route)
  }
  function enter(i: number) {
    navigate(imsHref(modules[i].route))
  }

  useEffect(() => {
    const el = canvas.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let controller: AbortController
    let boot: number
    function stop() {
      window.clearTimeout(boot)
      controller?.abort()
      scene.current?.dispose()
      scene.current = undefined
      setRendered(false)
    }
    function start() {
      stop()
      if (motion.matches || !window.WebGL2RenderingContext) return
      controller = new AbortController()
      const signal = controller.signal
      import('../scene/mount.js')
        .then(async ({ mount }) => {
          if (signal.aborted) return
          const gallery = await mount(el, modules, position.current, stage.current, signal)
          if (signal.aborted) {
            gallery?.dispose()
            return
          }
          scene.current = gallery
          gallery?.chapter(stage.current, true)
          gallery?.move(position.current, true)
          setRendered(Boolean(gallery))
        })
        .catch(() => {
          if (!signal.aborted) stop()
        })
    }
    // Let the lightweight prelude paint before a cold WebGL context compiles the shaders.
    boot = window.setTimeout(start, first.current ? 920 : 0)
    motion.addEventListener('change', start)
    el.addEventListener('webglcontextlost', stop)
    return () => {
      motion.removeEventListener('change', start)
      el.removeEventListener('webglcontextlost', stop)
      stop()
    }
  }, [])

  useEffect(() => {
    let accumulated = 0,
      last = 0,
      stepped = -Infinity
    const restore = () => {
      if (location.hash === '#flow' || location.hash === '#login' || location.hash === '#collaboration') return
      const next = initialChapter()
      if (next === gallery) move(initial() - position.current)
      select(next, true)
    }
    const resetWheel = () => {
      accumulated = 0
      last = 0
      stepped = -Infinity
    }
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || document.querySelector('dialog[open]')) return
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (!delta) return
      e.preventDefault()
      const now = performance.now()
      if (now - last > 175) resetWheel()
      if (Math.sign(delta) !== Math.sign(accumulated)) accumulated = 0
      last = now
      accumulated += delta * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
      if (Math.abs(accumulated) < 40 || now - stepped < (stage.current === gallery ? 310 : 660)) return
      step(Math.sign(accumulated))
      accumulated = 0
      stepped = now
    }
    const keyboard = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]')) return
      const i = wrap(position.current)
      if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) step(1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) step(-1)
      else if (e.key === 'Home') {
        move(-i)
        if (stage.current === home) history.replaceState(history.state, '', '#top')
        else select(home)
      } else if (e.key === 'End') {
        select(gallery, true)
        move(count - i - 1)
      } else if ((e.target as Element)?.closest('a,button,input,textarea,select')) return
      else if (e.key === ' ') step(e.shiftKey ? -1 : 1)
      else if (e.key === 'Enter') {
        if (stage.current === gallery) enter(i)
        else step(1)
      } else return
      e.preventDefault()
    }
    document.addEventListener('beforetoggle', resetWheel, true)
    window.addEventListener('hashchange', restore)
    window.addEventListener('keydown', keyboard)
    window.addEventListener('wheel', wheel, { passive: false })
    return () => {
      document.removeEventListener('beforetoggle', resetWheel, true)
      window.removeEventListener('hashchange', restore)
      window.removeEventListener('keydown', keyboard)
      window.removeEventListener('wheel', wheel)
    }
  }, [navigate])

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function distance(event: PointerEvent<HTMLDivElement>, start: { x: number; y: number }) {
    const dx = start.x - event.clientX,
      dy = start.y - event.clientY
    return Math.abs(dx) > Math.abs(dy) ? dx : dy
  }

  function followDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    if (stage.current !== gallery) {
      if (stage.current === home && Math.abs(event.clientX - start.x) > Math.abs(event.clientY - start.y)) {
        scene.current?.spin(event.movementX * 0.009)
      }
      return
    }
    const step = Math.max(160, Math.min(innerHeight, innerWidth) * 0.42)
    const offset = Math.max(-1, Math.min(1, distance(event, start) / step))
    scene.current?.move(position.current + offset)
  }
  function cancelDrag() {
    drag.current = null
    scene.current?.move(position.current)
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    const delta = distance(event, start)
    cancelDrag()
    if (Math.abs(delta) > 23) {
      if (stage.current === home && Math.abs(event.clientX - start.x) > Math.abs(event.clientY - start.y))
        return
      step(Math.sign(delta))
      return
    }
    if (stage.current !== gallery) {
      step(1)
      return
    }
    const hit = scene.current?.pick(event.clientX, event.clientY)
    if (hit !== undefined) {
      if (hit >= 0) enter(hit)
    } else {
      const tile = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-card]')
      if (tile) enter(Number(tile.dataset.card))
    }
  }

  return (
    <main
      data-chapter={chapter}
      data-inert-scroll
      id={chapter === home ? 'top' : chapter === about ? 'about' : 'modules'}
      className={'portal-gallery' + (rendered ? ' has-webgl' : '')}
      style={{ '--tint': current.color } as CSSProperties}
      aria-label={chapter === gallery ? '业务模块' : '平台门户'}
    >
      <h1 className="sr-only">{systemName}</h1>
      <div
        className="orbit"
        onPointerDown={down}
        onPointerUp={up}
        onPointerMove={followDrag}
        onPointerCancel={cancelDrag}
        aria-hidden="true"
      >
        <canvas ref={canvas} />
        {!rendered && chapter !== gallery && (
          <div className="opening-mark">
            <img alt="" draggable="false" src={systemLogo} />
          </div>
        )}
        {!rendered &&
          chapter === gallery &&
          [-1, 0, 1].map((offset) => {
            const i = wrap(index + offset),
              item = modules[i]
            return (
              <div
                key={i}
                className={'plate slot-' + (offset + 1)}
                data-card={i}
                style={
                  { '--tint': item.color, '--media': 'url(/assets/' + item.image + '.png)' } as CSSProperties
                }
              >
                <span>
                  {numberLabel(i)}　/　{item.label}
                </span>
                <strong>{item.name}</strong>
                <p>{item.detail}</p>
              </div>
            )
          })}
      </div>
      {chapter !== gallery ? (
        <Opening
          first={first.current}
          about={chapter === about}
          select={(next) => select(next, next === gallery && chapter === home)}
        />
      ) : (
        <>
          <div className="orbit-controls">
            <div className="position-count" aria-hidden="true">
              <b>{numberLabel(index)}</b> / {numberLabel(count - 1)}
            </div>
            <div className="stepper">
              <button aria-label="上一个模块" onClick={() => move(-1)}>
                <Icon name="arr" />
              </button>
              <ImsLink className="open-module" to={current.route}>
                <span aria-live="polite">进入{current.name}</span>
                <Icon name="launch" />
              </ImsLink>
              <button aria-label="下一个模块" onClick={() => move(1)}>
                <Icon name="arr" />
              </button>
            </div>
            <small>
              <span>滚轮切换</span>
              <span>滑动切换</span> · 点击进入
            </small>
          </div>
          <nav aria-label="模块索引" className="module-strip">
            {modules.map((item, i) => (
              <ImsLink key={item.route} to={item.route} current={i === index}>
                <small>{numberLabel(i)}</small>
                {item.name}
              </ImsLink>
            ))}
          </nav>
        </>
      )}
    </main>
  )
}
