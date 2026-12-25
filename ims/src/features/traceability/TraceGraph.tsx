import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Icon } from '../../components/icons/Icon'
import { arrange, type Star, type Point } from './trace-layout'
import { weight, type Branch, type Journey } from './trace-stages'
import { TraceField } from './TraceField'
import { useTraceCamera } from './useTraceCamera'

type Props = {
  globe: boolean
  setGlobe: (v: boolean) => void
  branches: Branch[]
  steps: Journey
  selected: string
  active: number
  reverse: boolean
  connections: boolean
  playing: boolean
  toggle: () => void
  choose: (id: string, step: number) => void
}
const color = (value: string) => ({ '--star': value }) as CSSProperties
const shortId = (id: string) => id.split('-').at(-1)
function Process({
  branch,
  steps,
  active,
  reverse,
  choose,
  close,
  portrait,
}: Pick<Props, 'active' | 'reverse' | 'choose' | 'steps'> & { branch: Branch; close?: () => void; portrait: boolean }) {
  const b = branch.order
  const mid = Math.ceil(steps.length / 2)
  const points = steps.map((_, i) => {
    const left = i < mid
    const count = left ? mid : steps.length - mid
    const n = left ? i : steps.length - 1 - i
    const t = count > 1 ? (2 * n) / (count - 1) - 1 : 0
    // Stagger long chains so adjacent buttons stay separate on a short screen.
    const x = count > 5
      ? (portrait ? 111 : 255) + (n % 2 ? 1 : -1) * (portrait ? 24 : 65) - t * t * (portrait ? 14 : 68)
      : (portrait ? 122 : 320) - t * t * (portrait ? 25 : 144)
    return { x: left ? -x : x, y: t * 170 }
  })
  return (
    <div className={'tg-focus' + (reverse ? ' backward' : '')}>
      {close && (
        <button autoFocus className="tg-return" onClick={close}>
          <Icon name="ArrowRight" size={16} />
          返回全图
        </button>
      )}
      <div className="tg-process">
        <svg
          preserveAspectRatio="none"
          viewBox={portrait ? '-166 -224 332 448' : '-405 -228 810 456'}
          aria-hidden
        >
          {points.map(({ x, y }, i) => {
            const s = steps[i]
            const d = 'M 0 0 C ' + [x * 0.48, y * 0.06, x * 0.54, y, x, y].join(' ')
            return (
              <g key={s.short} className={s.state + (i === active ? ' lit' : '')}>
                <path
                  d={d}
                  stroke="currentColor"
                  fill="none"
                  opacity=".55"
                  strokeDasharray={s.state === 'pending' ? '4 5' : undefined}
                />
                {s.state !== 'pending' && (
                  <path
                    d={d}
                    className="tg-flux"
                    fill="none"
                    pathLength="100"
                    style={{ animationDelay: -i * 0.19 + 's' }}
                  />
                )}
              </g>
            )
          })}
        </svg>
        <div className="tg-core">
          <b>{shortId(b.id)}</b>
          <span>{b.status}</span>
        </div>
        {steps.map((s, i) => (
          <button
            key={s.short}
            className={'tg-branch ' + s.state}
            aria-pressed={active === i}
            aria-label={s.title}
            title={[s.title, s.status, s.summary].join(' · ')}
            style={{
              left: 50 + (points[i].x / (portrait ? 332 : 810)) * 100 + '%',
              top: 50 + (points[i].y / (portrait ? 448 : 456)) * 100 + '%',
              animationDelay: i * 32 + 'ms',
            }}
            onClick={() => choose(b.id, i)}
          >
            <i className="tg-dot">
              <Icon name={s.icon} size={19} />
            </i>
            {s.short}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function TraceGraph({
  globe,
  setGlobe,
  branches,
  steps,
  selected,
  active,
  choose,
  connections,
  playing,
  toggle,
  reverse,
}: Props) {
  const { host, rotation, gestures, size, unit, portrait, view, focused, reset, zoom, fly, shifted } =
    useTraceCamera(playing, branches.length === 1, globe)
  const scene = useMemo(() => arrange(branches, portrait), [branches, portrait])
  const [hover, setHover] = useState('')
  // A fast move can enter and leave a button before React commits the first update.
  const pendingHover = useRef('')
  function highlight(id: string) {
    if (id === pendingHover.current) return
    pendingHover.current = id
    setHover(id)
  }
  const current = scene.stars.find((s) => s.branch.order.id === selected)!
  const hot = scene.stars.find((s) => s.branch.order.id === hover)
  const peek = hot?.branch.order
  const scale = unit * view.k
  const screen = ({ x, y }: Point) => ({ left: view.x + x * scale, top: view.y + y * scale })
  const detail = scale > 1.58
  const single = branches.length === 1
  const inspect = focused || single
  function select(s: Star) {
    choose(s.branch.order.id, -1)
    highlight('')
    fly(globe ? { x: scene.w / 2, y: scene.h / 2 } : s, globe ? 1 : Math.max(view.k, 2.35), true)
  }
  const mapVisible = shifted && !inspect && !globe
  return (
    <>
      {!single && (
        <div className="tg-mode" role="group" aria-label="图谱视图">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              aria-pressed={globe === v}
              onClick={() => {
                if (globe !== v || inspect) {
                  highlight('')
                  reset()
                  setGlobe(v)
                }
              }}
            >
              {v ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  aria-hidden
                >
                  <circle cx="10" cy="10" r="8" />
                  <ellipse cx="10" cy="10" rx="3.6" ry="8" />
                  <path d="M2 10h16" />
                </svg>
              ) : (
                <Icon name="Layers" size={16} />
              )}
              {v ? '球形' : '平面'}
            </button>
          ))}
        </div>
      )}
      <div
        className="tg-viewport"
        onPointerDownCapture={() => highlight('')}
        style={{ touchAction: single ? 'pan-y' : 'none' }}
        ref={host}
        tabIndex={0}
        aria-label={
          globe ? '球形图谱，滚轮缩放，拖动或使用方向键旋转' : '平面图谱，滚轮缩放，拖动平移，按零复位'
        }
        {...gestures}
      >
        <div
          data-compact={scale <= 0.56}
          data-globe={globe}
          className={'tg-network' + (inspect ? ' inspecting' : '')}
          inert={inspect}
        >
          <TraceField
            scene={scene}
            globe={globe}
            rotation={rotation}
            inspecting={inspect}
            hot={hot}
            unit={unit}
            camera={view}
            highlight={hot || current}
            connections={connections}
            reverse={reverse}
            playing={playing}
          />
          {scene.stars.map((s) => {
            const b = s.branch.order
            const pos = screen(s)
            const picked = s === current
            const radius = s.size * Math.min(1.65, Math.max(0.65, Math.sqrt(scale)))
            const show =
              picked || hot === s || (globe ? view.k > 1.8 || s.seed > 0.72 : scale > 0.56 || s.seed > 0.79)
            return (
              <button
                key={b.id}
                className={'tg-order' + (picked ? ' picked' : '') + (hot === s ? ' hot' : '')}
                style={
                  {
                    ...pos,
                    ...color(s.group.color),
                    '--r': radius + 'px',
                    '--delay': -s.seed * 4 + 's',
                  } as CSSProperties
                }
                onClick={() => select(s)}
                aria-label={[b.id, b.company, b.status, b.trust?.status].join(' ')}
                aria-pressed={picked}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse' && !e.buttons) highlight(b.id)
                }}
                onPointerLeave={() => highlight('')}
                onFocus={(e) => {
                  if (e.target.matches(':focus-visible')) {
                    highlight(b.id)
                    if (
                      !globe &&
                      (pos.left < 10 || pos.left > size.w - 10 || pos.top < 10 || pos.top > size.h - 10)
                    )
                      fly(s, view.k)
                  }
                }}
                onBlur={() => highlight('')}
              >
                <i className="tg-star" />
                {b.trust?.status === '待复核' && <i className="tg-review" aria-hidden="true">!</i>}
                {show && (
                  <span className="tg-no">
                    {detail ? b.id : shortId(b.id)}
                    {detail && (
                      <small>
                        {b.status} · {weight(b.amount)}
                      </small>
                    )}
                  </span>
                )}
              </button>
            )
          })}
          {!globe &&
            scene.groups.map((g) => (
              <button
                key={g.name}
                className={'tg-group' + (scale < 0.84 ? ' dense' : '')}
                style={{ ...screen(g), ...color(g.color) }}
                onClick={() => fly(g, Math.min(4, Math.max(1.65, portrait ? 540 / g.rx : 565 / g.rx)))}
                title={'聚焦' + g.name}
              >
                <strong>{g.name}</strong>
                <span>{g.count} 单</span>
              </button>
            ))}
          {peek && hot && !inspect && (
            <div
              role="status"
              className="tg-tooltip"
              style={{
                left: Math.min(Math.max(screen(hot).left, 135), size.w - 135),
                top: screen(hot).top + (screen(hot).top > 105 ? -99 : 32),
              }}
            >
              <b>{peek.id}</b>　{peek.status}　{weight(peek.amount)}　<b data-trust={peek.trust?.status}>{peek.trust?.status}</b>
              <br />
              {peek.company} · {peek.site}
            </div>
          )}
        </div>
        {inspect && (
          <Process
            branch={current.branch}
            steps={steps}
            active={active}
            reverse={reverse}
            choose={choose}
            close={single ? undefined : reset}
            portrait={portrait}
          />
        )}
      </div>
      {globe && !inspect && (
        <div className="tg-key">
          {scene.groups.map((g) => (
            <span style={color(g.color)} key={g.name}>
              {g.name} <b>{g.count}</b>
            </span>
          ))}
        </div>
      )}
      <div className="tg-zoom">
        <button title={playing ? '暂停动效' : '播放动效'} onClick={toggle}>
          <Icon name={playing ? 'Pause' : 'Play'} size={16} />
        </button>
        {!single && (
          <>
            <button title="缩小" disabled={view.k <= 1 || single} onClick={() => zoom(1 / 1.35)}>
              <Icon name="Minus" size={16} />
            </button>
            <button title="复位图谱" onClick={reset}>
              {Math.round(view.k * 100)}%
            </button>
            <button title="放大" disabled={view.k >= 8 || single} onClick={() => zoom(1.35)}>
              <Icon name="Plus" size={16} />
            </button>
            <button title="全图" onClick={reset}>
              <Icon name="Maximize" size={16} />
            </button>
            <button title={'定位 ' + selected} onClick={() => select(current)}>
              <Icon name="Crosshair" size={16} />
            </button>
          </>
        )}
      </div>
      {mapVisible && (
        <button className="tg-mini" aria-label="返回全图" onClick={reset}>
          <svg viewBox={'0 0 ' + scene.w + ' ' + scene.h}>
            {scene.stars.map((s) => (
              <circle key={s.branch.order.id} cx={s.x} cy={s.y} r="10" fill={s.group.color} />
            ))}
            <rect
              x={-view.x / scale}
              y={-view.y / scale}
              width={size.w / scale}
              height={size.h / scale}
              fill="#83fff422"
              stroke="#96f8f2"
              strokeWidth="11"
            />
          </svg>
        </button>
      )}
      {!shifted && !single && (
        <span className="tg-hint">
          {portrait ? '双指缩放' : '滚轮缩放'} · {globe ? '拖动旋转' : '拖动平移'}
        </span>
      )}
    </>
  )
}
