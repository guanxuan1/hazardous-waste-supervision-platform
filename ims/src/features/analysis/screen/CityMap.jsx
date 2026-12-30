import { useState, useLayoutEffect, useRef } from 'react'
import { useStreetCurves } from '../components/useStreetCurves'
import { DetailMap, MAX_ZOOM, nextZoom } from '../components/DetailMap'
import { Icon } from '../../../components/icons/Icon'
import { interpolate, compact, amount, colors, total } from './screenData'

const layerNames = {
  sites: '产废企业',
  centers: '处置单位',
  risk: '风险标记',
  cars: '执行车辆',
  routes: '执行路线',
  flows: '当日任务流向',
  water: '废水线路',
  labels: '企业名称',
  week: '周预测',
  alarmCounts: '预警数',
}
const place = ([x, y]) => ({ left: x / 10 + '%', top: y / 7.4 + '%' })
const limit = (x, low, high) => Math.min(high, Math.max(low, x))
const emptyView = { zoom: 1, dx: 0, dy: 0 }
function useView(ref, city) {
  const [size, setSize] = useState([0, 0])
  const [view, setView] = useState(emptyView)
  const [w, h] = size
  const base = Math.min(w, (h * 1000) / (city ? 740 : 410))
  const width = base * view.zoom,
    height = width * 0.74
  const maxX = Math.max(0, (width - w) / 2 + 18),
    maxY = Math.max(0, (height - h) / 2 + 18)
  // Retain the geographic center when a sidebar changes the available map width.
  const dx = limit(view.dx * base, -maxX, maxX),
    dy = limit(view.dy * base, -maxY, maxY)
  function set({ zoom, dx, dy }) {
    setView({ zoom, dx: dx / (base || 1), dy: dy / (base || 1) })
  }
  const drag = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    function measure() {
      setSize([el.clientWidth, el.clientHeight])
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [ref])
  const reset = () => set(emptyView)
  function zoomBy(delta, px = 0, py = 0, point) {
    const zoom = nextZoom(view.zoom, delta)
    if (zoom === 1) return reset()
    if (point) {
      const ratio = (base * zoom) / 1000
      return set({ zoom, dx: px - (point[0] - 500) * ratio, dy: py - (point[1] - 370) * ratio })
    }
    const k = zoom / view.zoom
    set({ zoom, dx: px - (px - dx) * k, dy: py - (py - dy) * k })
  }
  function center(xy, zoom = Math.max(1.7, view.zoom)) {
    if (xy) set({ zoom, dx: ((500 - xy[0]) * base * zoom) / 1000, dy: ((370 - xy[1]) * base * zoom) / 1000 })
  }
  const events = {
    onWheel(e) {
      if (e.ctrlKey || e.metaKey) return
      const box = ref.current.getBoundingClientRect()
      const marker = e.target.closest('.ds-truck,.ds-point,.ds-liquid')
      const xy = marker && [parseFloat(marker.style.left) * 10, parseFloat(marker.style.top) * 7.4]
      zoomBy(e.deltaY > 0 ? -0.25 : 0.25, e.clientX - box.left - w / 2, e.clientY - box.top - h / 2, xy)
    },
    onDoubleClick(e) {
      if (e.target.closest('button,a,input,label,summary,details,[role=button]')) return
      const box = ref.current.getBoundingClientRect()
      zoomBy(0.75, e.clientX - box.left - w / 2, e.clientY - box.top - h / 2)
    },
    onPointerDown(e) {
      if (e.button !== 0 || e.target.closest('button,a,input,label,summary,details,[role=button]')) return
      drag.current = { x: e.clientX - dx, y: e.clientY - dy }
      ref.current.setPointerCapture(e.pointerId)
    },
    onPointerMove(e) {
      if (drag.current && view.zoom > 1)
        set({ zoom: view.zoom, dx: e.clientX - drag.current.x, dy: e.clientY - drag.current.y })
    },
    onLostPointerCapture() {
      drag.current = null
    },
    onKeyDown(e) {
      const shift = { ArrowLeft: [60, 0], ArrowUp: [0, 60], ArrowRight: [-60, 0], ArrowDown: [0, -60] }[e.key]
      if (shift) {
        e.preventDefault()
        set({ zoom: view.zoom, dx: dx + shift[0], dy: dy + shift[1] })
      }
      if (e.key === '+' || e.key === '=') zoomBy(0.5)
      if (e.key === '-') zoomBy(-0.5)
      if (e.key === '0') reset()
    },
  }
  return {
    width,
    height,
    viewportWidth: w,
    viewportHeight: h,
    style: { width, height, left: (w - width) / 2 + dx, top: (h - height) / 2 + dy },
    position: view,
    restore: setView,
    events,
    center,
    reset,
    zoomBy,
    zoom: view.zoom,
  }
}

function markerStyle(r, mode, layers, month, risk, loadTab) {
  const alert = r.alarms.find((a) => risk === '全部' || risk === a.level)
  const alarms = layers.risk && alert
  if (r.center) return ['violet', null]
  if (mode === 'device')
    return [r.offline.length ? 'red' : 'aqua', r.hardware.length ? r.hardware.length + '台' : null]
  if (mode === 'risk')
    return alarms
      ? [colors[alert.level], r.alarms.filter((a) => risk === '全部' || a.level === risk).length + '单']
      : ['dim', null]
  if (mode === 'forecast' && loadTab === '周预测')
    return [r.week == null ? 'dim' : 'cyan', r.week != null ? amount(r.week) + 't' : null]
  if (mode === 'forecast')
    return [r.level >= 85 ? 'red' : r.level >= 70 ? 'gold' : 'aqua', r.level != null ? r.level + '%' : null]
  if (mode === 'water') {
    const tickets = r.water.filter((t) => t.collectDay?.startsWith(month) && t.collected != null)
    const gap = r.diff.some((t) => t.collectDay?.startsWith(month))
    return gap
      ? ['gold', '现场偏差']
      : tickets.length
        ? ['cyan', amount(total(tickets, 'collected')) + 't']
        : ['dim', null]
  }
  if (mode === 'dispatch' && r.water.some(t=>t.status==='待调度')) return ['gold','待调度']
  if (mode === 'dispatch' && r.water.some(t=>t.status==='待转移')) return ['blue','已派车']
  if (mode === 'dispatch' && r.transferring.length) return ['cyan',r.transferring.length+' 单']
  if (mode === 'dispatch')
    return r.pending.length ? ['gold', '待派'] : r.trips.length ? ['blue', null] : ['dim', null]
  return [alarms ? colors[alert.level] : r.offline.length ? 'red' : 'aqua', null]
}

// Attach offset symbols to their actual route positions. Resolve collisions in display pixels.
function callouts(vehicles, transfer, active, replay, view) {
  const projected = (xy) => xy.map((v) => (v * view.width) / 1000)
  const taken = active.map((r) => projected(r.xy))
  const gap = Math.min(42, Math.max(23, view.width / 32 / view.zoom))
  const offsets = [
    [0, 0],
    [1, -1],
    [-1, 1],
    [1, 1],
    [-1, -1],
    [0, -1.45],
    [0, 1.45],
    [1.45, 0],
    [-1.45, 0],
    [2, -1],
    [-2, 1],
    [2, 1],
    [-2, -1],
  ]
  const result = new Map()
  for (const t of [...vehicles, ...transfer]) {
    const pos = interpolate(
      t.path,
      t.kind === 'water' ? 0.56 : replay?.plate === t.plate ? replay.percent / 100 : t.percent / 100,
    )
    const [x, y] = projected(pos)
    const [a, b] = offsets.find(([u, v]) =>
      taken.every(([px, py]) => Math.hypot(px - x - u * gap, py - y - v * gap) > gap * 0.91),
    ) || [0, 0]
    const dx = a * gap,
      dy = b * gap
    taken.push([x + dx, y + dy])
    result.set(t, {
      ...place(pos),
      marginLeft: dx,
      marginTop: dy,
      '--len': Math.hypot(dx, dy) + 'px',
      '--rot': Math.atan2(-dy, -dx) + 'rad',
    })
  }
  // Plate labels also need room around the pin. Reserve their boxes before drawing the next plate.
  const plates = []
  const half = Math.max(30, gap * 1.22)
  const lift = Math.max(24, gap)
  for (const [i, t] of vehicles.entries()) {
    const [x, y] = taken[active.length + i]
    const candidates = [
      ['bottom', 0, lift],
      ['top', 0, -lift],
      ['right', half + lift * 0.65, 0],
      ['left', -half - lift * 0.65, 0],
    ]
    let best = 'bottom',
      cost = Infinity
    for (const [side, dx, dy] of candidates) {
      const a = x + dx,
        b = y + dy
      // Keep the plate visible when workspace navigation narrows the map.
      const left = a + view.style.left,
        top = b + view.style.top
      const edge =
        left < half + 6 || left > view.viewportWidth - half - 6 || top < 13 || top > view.viewportHeight - 16
      const collisions =
        (edge ? taken.length + plates.length + 1 : 0) +
        taken.filter(
          ([u, v], j) =>
            j !== active.length + i && Math.abs(u - a) < half + lift * 0.62 && Math.abs(v - b) < lift,
        ).length +
        plates.filter(([u, v]) => Math.abs(u - a) < half * 2 && Math.abs(v - b) < lift).length
      if (collisions < cost) {
        best = side
        cost = collisions
      }
    }
    const [, dx, dy] = candidates.find(([side]) => side === best)
    plates.push([x + dx, y + dy])
    result.get(t)['--plate-x'] = dx + 'px'
    result.get(t)['--plate-y'] = dy + 'px'
  }
  return result
}
// The overview connects declared origins and destinations. These links carry
// no vehicle coordinates. Zoom and playback always use the road geometry.
function dayFlows(jobs, model) {
  const links = new Map()
  for (const task of jobs) {
    if (task.date !== model.today || task.status === '已批准') continue
    const source = model.byName.get(task.company)
    const target = model.byName.get(task.destination)
    if (!source?.xy || !target?.xy || target === source) continue
    const key = source.id + '/' + target.id
    if (links.has(key)) continue
    const [x, y] = source.xy,
      [u, v] = target.xy
    const bend = (x > u ? 1 : -1) * 0.46
    const cx = (x + u) / 2 + (v - y) * bend,
      cy = (y + v) / 2 - (u - x) * bend
    links.set(key, `M${x} ${y} Q${cx} ${cy} ${u} ${v}`)
  }
  return [...links]
}

function DayFlows({ links }) {
  return (
    <svg className="dc-flows" viewBox="0 0 1000 740" fill="none" aria-hidden="true">
      {links.map(([key, arc], i) => (
        <g key={key} style={{ animationDelay: -i * 0.43 + 's' }}>
          <path d={arc} strokeWidth="9" opacity=".13" />
          <path d={arc} strokeWidth="2.4" opacity=".94" />
          <path
            className="dc-pulse"
            d={arc}
            pathLength="100"
            strokeWidth="3.3"
            strokeLinecap="round"
            strokeDasharray="9 91"
          />
        </g>
      ))}
    </svg>
  )
}

function Tracks({ items, selection }) {
  return (
    <svg
      className="ds-paths"
      viewBox="0 0 1000 740"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {items.map((t, i) => {
        const color =
          t.kind === 'water' ? 'cyan' : t.kind === 'draft' ? 'gold' : t.status === '在途' ? 'blue' : 'violet'
        const path = t.path.join(' ')
        const bright =
          selection &&
          (selection.id === t.id ||
            selection.plate === t.plate ||
            selection.name === t.company ||
            selection.name === t.destination)
        return (
          <g className={color + (bright ? ' highlighted' : '')} key={t.id + i}>
            <polyline points={path} stroke="#06151e" strokeWidth="8" />
            <polyline points={path} stroke="currentColor" opacity=".25" strokeWidth="10" />
            <polyline
              points={path}
              stroke="currentColor"
              strokeWidth="4.5"
              strokeDasharray={t.kind === 'draft' ? '10 7' : undefined}
            />
            <polyline
              points={path}
              className="ds-flow"
              stroke="white"
              strokeWidth="2.5"
              strokeDasharray="2 32"
            />
          </g>
        )
      })}
    </svg>
  )
}

export function CityMap({
  jobs,
  camera,
  restoreCamera,
  planning,
  preview,
  model,
  mode,
  historyTrip,
  loadTab,
  setLoadTab,
  rows = [],
  layers,
  setLayers,
  company,
  selection,
  replay,
  waterLines,
  focus,
  openTrip,
  month,
  risk,
  query = '',
  zone,
  resetCount,
  route,
  routeMetric,
  close,
}) {
  const ref = useRef(null)
  const view = useView(ref, model.city)
  const trace = useStreetCurves()
  const [hover, tip] = useState(null)
  const [options, toggle] = useState(false)
  const names = model.waterOnly ? {sites: "收运站点", centers: "处置企业", water: "收运路线", risk: "风险标记", labels: "企业名称"} : planning?.layers ?? (route ? { ...layerNames, planned: '预演路线' } : layerNames)
  const active = planning?.points ?? rows.filter((r) => r.xy && (r.center ? layers.centers : layers.sites))
  const match = (t) =>
    !query.trim() ||
    rows.some(
      (r) => r.name === t.company || r.name === t.destination || t.records?.some((b) => b.company === r.name),
    )
  const rawTrips = historyTrip
    ? [historyTrip]
    : layers.cars && ['overview', 'dispatch'].includes(mode)
      ? model.trucks.filter((t) => t.path.length && match(t))
      : []
  const streetRoute = (t) => ({ ...t, path: model.city ? trace(t.path) : t.path })
  const vehicles = (planning?.trips ?? rawTrips).map(streetRoute)
  const transfer = !historyTrip && layers.water ? waterLines.filter(match).map(streetRoute) : []
  const proposals = layers.planned && route && match(route) ? [streetRoute(route)] : []
  const lines = [...(layers.routes ? vehicles : []), ...transfer, ...proposals]
  const offsets = callouts(vehicles, transfer, active, replay, view)
  const blockers = [...active.map((r) => r.xy)]
  for (const offset of offsets.values()) {
    const scale = 1000 / (view.width || 1000)
    blockers.push([
      parseFloat(offset.left) * 10 + offset.marginLeft * scale,
      parseFloat(offset.top) * 7.4 + offset.marginTop * scale,
    ])
  }
  const links =
    mode === 'overview' &&
    layers.flows &&
    layers.sites &&
    layers.centers &&
    !selection &&
    !query.trim() &&
    !historyTrip &&
    view.zoom === 1
      ? dayFlows(jobs, model)
      : []
  const hovered = model.byName.get(hover)
  const picked = selection?.name
  useLayoutEffect(() => {
    view.reset()
    tip(null)
    toggle(false)
  }, [zone, resetCount])
  useLayoutEffect(() => {
    if (query.trim()) view.reset()
  }, [query])
  useLayoutEffect(() => {
    const selected = vehicles.find((t) => t.plate === selection?.plate)
    const coord = selected
      ? interpolate(selected.path, (replay?.percent ?? selected.percent) / 100)
      : company?.xy
    if (coord && view.zoom > 1) view.center(coord, view.zoom)
    tip(null)
  }, [picked, selection?.plate])
  useLayoutEffect(() => {
    if (restoreCamera?.position) view.restore(restoreCamera.position)
  }, [restoreCamera])
  useLayoutEffect(() => {
    camera.current = view.position
  }, [camera, view.position])
  const title =
    mode === 'forecast'
      ? loadTab
      : mode === 'device'
        ? '设备数量'
        : mode === 'water'
          ? month + ' 收运量'
          : mode === 'dispatch'
            ? '收运点位'
            : mode === 'risk'
              ? '风险点位'
              : '业务点位'
  return (
    <div
      className="ds-map"
      data-overview={view.zoom === 1 && mode === 'overview' && !selection}
      data-wide={
        view.viewportWidth >= 600 &&
        view.viewportWidth > 1.77 * view.viewportHeight &&
        view.viewportHeight > 255 &&
        view.zoom === 1 &&
        model.city &&
        !selection
      }
      ref={ref}
      {...view.events}
      tabIndex={0}
      aria-label={(model.city ? '东莞' : '园区') + '调度地图，滚轮缩放，方向键平移，0 复位'}
    >
      {model.city && <DetailMap dark view={view} points={blockers} />}
      <div className="ds-world" style={view.style}>
        {model.city ? (
          <img
            className="ds-base"
            alt="东莞市道路和镇街"
            draggable={false}
            src="/assets/dongguan-screen.svg"
          />
        ) : (
          <img className="ds-base ds-local" alt="园区模拟路网" draggable={false} src="/assets/streets.svg" />
        )}
        {links.length > 0 && <DayFlows links={links} />}
        {planning ? (
          planning.render({ view, trace, place, offsets })
        ) : (
          <Tracks items={lines} selection={selection} />
        )}
        {!planning &&
          active.map((r) => {
            const [color, tag] = markerStyle(r, mode, layers, month, risk, loadTab)
            const selected = picked === r.name
            const extra = [
              layers.week && r.week != null && amount(r.week) + 't',
              layers.alarmCounts && r.alarms.length > 0 && r.alarms.length + '单',
            ].filter(Boolean)
            const label = [
              selected || layers.labels || view.zoom >= 2.5 ? compact(r.name) : extra.length ? null : tag,
              ...extra,
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <button
                key={r.id}
                className={
                  'ds-point ' + color + (r.center ? ' is-center' : '') + (selected ? ' is-selected' : '')
                }
                style={place(r.xy)}
                aria-label={r.name}
                aria-pressed={selected}
                onClick={() =>
                  focus(
                    r.name,
                    mode === 'water'
                      ? '废水'
                      : mode === 'device'
                        ? '设备'
                        : mode === 'dispatch'
                          ? '批次'
                          : mode === 'risk'
                            ? '预警'
                            : '概况',
                  )
                }
                onDoubleClick={() => view.center(r.xy, nextZoom(view.zoom, 0.8))}
                onMouseEnter={() => tip(r.name)}
                onMouseLeave={() => tip(null)}
                onFocus={() => tip(r.name)}
                onBlur={() => tip(null)}
              >
                {r.center ? <Icon name="Building2" size={15} /> : <i />}
                {label && (
                  <span>
                    {label}
                    {selected && (
                      <small>
                        {mode === 'water'
                          ? r.water.filter(t => t.collectDay?.startsWith(month) && t.collected != null).length + ' 份当月收运联单'
                          : r.center
                            ? r.water.length + ' 份收水联单'
                            : (r.level != null ? '液位 ' + r.level + '% · ' : '') +
                              r.alarms.length +
                              ' 单预警'}
                      </small>
                    )}
                  </span>
                )}
                {!label && r.center && <span>{model.waterOnly ? compact(r.name) : r.zone.slice(0, 2) + '中心'}</span>}
              </button>
            )
          })}
        {vehicles.map((t) => (
          <button
            className={'ds-truck ' + (planning ? 'cyan' : t.status === '在途' ? 'blue' : 'violet')}
            key={t.plate}
            {...(planning ? { title: t.plate + ' · 预演起点' } : preview(t))}
            style={offsets.get(t)}
            aria-label={t.plate + ' ' + t.status}
            onClick={() =>
              t.kind === 'history'
                ? view.center(interpolate(t.path, (replay?.percent || 0) / 100))
                : openTrip(t)
            }
          >
            <Icon name="Truck" size={16} />
            <span data-plate>{t.plate}</span>
          </button>
        ))}
        {transfer.map((t) => (
          <button
            key={t.id}
            className="ds-liquid cyan"
            style={offsets.get(t)}
            aria-label={'收水联单 ' + t.id}
            {...preview(t)}
            onClick={() => focus(t.company, '废水', t.id)}
          >
            <Icon name="Droplets" size={16} />
          </button>
        ))}
      </div>
      <div className="ds-layer">
        <button className="ds-btn" aria-expanded={options} onClick={() => toggle(!options)}>
          <Icon name="Layers" size={15} />
          {planning ? '图层开关' : '图层'}
          <Icon name="ChevronDown" size={13} />
        </button>
        {options && (
          <div className="ds-options">
            {Object.entries(names).map(([key, name]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={() => setLayers({ ...layers, [key]: !layers[key] })}
                />
                {name}
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="ds-compass">
        <span>N</span>
        <i />
      </div>
      <div className="ds-zoom">
        <button aria-label="放大地图" disabled={view.zoom >= MAX_ZOOM} onClick={() => view.zoomBy(0.5)}>
          <Icon name="Plus" />
        </button>
        <button aria-label="缩小地图" disabled={view.zoom <= 1} onClick={() => view.zoomBy(-0.5)}>
          <Icon name="Minus" />
        </button>
        <button aria-label="地图复位" onClick={view.reset}>
          <Icon name="Crosshair" />
        </button>
      </div>
      {historyTrip && (
        <div className="ds-strategy">
          <span>
            历史模拟 · {historyTrip.id}　{replay?.percent || 0}%
          </span>
          <button onClick={close}>结束回放</button>
        </div>
      )}
      {hovered && (
        <div className="ds-tip">
          <b>
            {compact(hovered.name)}　{hovered.town}
          </b>
          <span>
            {hovered.center ? '处置单位' : '液位 ' + (hovered.level ?? '—') + '%'}　{model.waterOnly ? hovered.water.length + ' 单' : hovered.batch.length + ' 批'}　{hovered.alarms.length} 单预警
          </span>
        </div>
      )}
      {!planning && !active.length && <div className="ds-zero">当前图层或筛选下没有点位</div>}
      {mode === 'forecast' && (!model.waterOnly || model.rows.some(r=>r.week!=null)) && (
        <div className="ds-strategy">
          {['液位', '周预测'].map((tab) => (
            <button key={tab} aria-pressed={loadTab === tab} onClick={() => setLoadTab(tab)}>
              {tab}
            </button>
          ))}
        </div>
      )}
      {route && (
        <div className="ds-strategy">
          <span>
            {route.id} · {routeMetric === 'km' ? '里程优先' : '时间优先'} · {route.km.toFixed(1)} km ·{' '}
            {route.mins} 分钟
          </span>
        </div>
      )}
      <div className="ds-map-foot">
        {planning ? (
          planning.legend
        ) : (
          <div className="ds-legend">
            {links.length > 0 && <span className="dc-flow-key">当日任务流向</span>}
            <span>
              <i className="aqua" />
              {mode === 'overview' ? '单位' : title} · {active.length} 家
            </span>
            <span>
              <Icon name="Building2" size={14} />
              处置
            </span>
            {mode === 'overview' && !historyTrip && !model.waterOnly && (
              <>
                <span className="dc-moving">
                  <Icon name="Truck" size={14} />
                  在途
                </span>
                <span className="dc-assigned">
                  <Icon name="Truck" size={14} />
                  已派车
                </span>
                <span className="cyan">
                  <Icon name="Droplets" size={14} />
                  废水
                </span>
              </>
            )}
            {mode === 'risk' || mode === 'overview' ? (
              <>
                <span>
                  <i className="red" />
                  高风险
                </span>
                <span>
                  <i className="gold" />
                  中风险
                </span>
                <span>
                  <i className="blue" />
                  低风险
                </span>
              </>
            ) : null}
            {mode === 'forecast' && loadTab === '液位' && (
              <>
                <span>
                  <i className="gold" />≥ 70%
                </span>
                <span>
                  <i className="red" />≥ 85%
                </span>
              </>
            )}
            {mode === 'dispatch' && (
              <span>
                <i className="gold" />
                待调度
              </span>
            )}
            {mode === 'device' && (
              <span>
                <i className="red" />
                有离线设备
              </span>
            )}
            {mode === 'water' && (
              <span>
                <i className="gold" />
                现场偏差
              </span>
            )}
          </div>
        )}
        {model.city ? (
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors · ODbL
          </a>
        ) : (
          <span>园区模拟路网</span>
        )}
      </div>
    </div>
  )
}
