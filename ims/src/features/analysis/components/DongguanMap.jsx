import { useLayoutEffect, useRef, useState } from 'react'
import { useWorkspace } from '../../supervision/stores/workspace'
import { cityPoint, points } from '../../logistics/domain/roadNetwork.js'
import { routePlan, tripPercent } from '../../logistics/domain/routePlan.js'
import { showRecord } from '../../registry/record-actions.js'
import { companies as companyRecord } from '../../registry/resources/companies.js'
import { Icon } from '../../../components/icons/Icon'
import { useStreetCurves } from './useStreetCurves'
import { DetailMap, MAX_ZOOM, nextZoom, useScrolledView } from './DetailMap'
import { useVehiclePreview } from './VehiclePreview'
import '../styles/dongguan.css'

function along(path, percent) {
  const lengths = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1]))
  let remaining = (lengths.reduce((a, b) => a + b, 0) * percent) / 100
  for (const [i, length] of lengths.entries()) {
    if (remaining <= length)
      return path[i].map((v, j) => v + ((path[i + 1][j] - v) * remaining) / (length || 1))
    remaining -= length
  }
  return path.at(-1)
}
const position = ([x, y]) => ({ left: x / 10 + '%', top: y / 7.4 + '%' })
const name = (text) => text.replace('（模拟）', '')
const types = ['全部', '产废企业', '处置单位', '有预警']
export function DongguanMap({ context }) {
  const { companies, batches, sites, alerts } = context.data
  const { date, zone } = useWorkspace((s) => s.scope)
  const [text, search] = useState('')
  const [type, filter] = useState('全部')
  const [selected, select] = useState('')
  const [zoom, scale] = useState(1)
  const [routes, toggle] = useState(true)
  const viewport = useRef(null)
  const view = useScrolledView(viewport, zoom)
  const scope = companies.filter((c) => (!zone || zone === c.zone) && cityPoint(c.name) != null)
  const rows = scope
    .map((c) => {
      const affected = alerts.filter((a) => a.company === c.name && a.status !== '已办结' && a.date <= date)
      const records = batches.filter(
        (b) => b.date <= date && (b.company === c.name || b.destination === c.name),
      )
      const site = sites.find((s) => s.company === c.name)
      const color = c.type === '处置单位' ? 'center' : affected.length ? 'warning' : 'producer'
      return { ...c, affected, records, site, color, xy: points[cityPoint(c.name)] }
    })
    .filter(
      (c) =>
        (type === '全部' || c.type === type || (type === '有预警' && c.affected.length)) &&
        [c.name, c.town, c.id, c.industry].join(' ').toLowerCase().includes(text.trim().toLowerCase()),
    )
  const active = rows.find((c) => c.id === selected) || rows[0]
  const trace = useStreetCurves()
  const inTransit = batches.filter(
    (b) =>
      b.status === '在途' &&
      b.date <= date &&
      cityPoint(b.company) != null &&
      cityPoint(b.destination) != null &&
      rows.some((c) => c.name === b.company || c.name === b.destination),
  )
  const trips = inTransit
    .filter((b, i, all) => all.findIndex((t) => t.plate === b.plate) === i)
    .map((b) => {
      const plan = routePlan(b, context)
      const records = inTransit.filter((r) => r.plate === b.plate)
      return {
        ...b,
        plan,
        records,
        vehicle: context.data.vehicles.find((v) => v.plate === b.plate),
        percent: tripPercent(b),
        load: records.reduce((n, r) => n + (r.handover ?? r.amount), 0),
        path: trace(plan.nodes.map((v) => points[v])),
      }
    })
  const [preview, vehicleCard] = useVehiclePreview(
    trips,
    alerts.filter((a) => a.status !== '已办结' && a.date <= date),
  )
  useLayoutEffect(() => {
    const el = viewport.current
    if (!active || !el) return
    el.scrollTo(
      (el.scrollWidth * active.xy[0]) / 1000 - el.clientWidth / 2,
      (el.scrollHeight * active.xy[1]) / 740 - el.clientHeight / 2,
    )
  }, [active?.id, zoom])
  const clear = () => {
    search('')
    filter('全部')
    select('')
    scale(1)
  }
  return (
    <section className="dg-board" aria-label="东莞市企业地图">
      {vehicleCard}
      <header>
        <div>
          <h2>东莞市企业地图</h2>
          <span>企业与车辆均为模拟数据</span>
        </div>
        <a className="dg-launch" href="#cockpit/screen">
          <Icon name="Maximize" size={17} />
          调度大屏
        </a>
        <div className="dg-key">
          <span>
            <i />
            产废企业
          </span>
          <span>
            <i className="center" />
            处置单位
          </span>
          <span>
            <i className="warning" />
            未办结预警
          </span>
          <label>
            <input type="checkbox" checked={routes} onChange={() => toggle(!routes)} />
            在途路线 · {trips.length} 辆
          </label>
        </div>
      </header>
      <div className="dg-grid">
        <div className="dg-stage">
          <DetailMap view={view} points={rows.map((c) => c.xy)} />
          <div className="dg-window" ref={viewport} tabIndex={0} aria-label="地图可缩放，使用方向键平移">
            <div className="dg-sheet" style={{ width: zoom * 100 + '%' }}>
              <img src="/assets/dongguan.svg" alt="东莞市镇街边界与道路" draggable="false" />
              {routes && (
                <svg viewBox="0 0 1000 740" aria-hidden="true">
                  {trips.map((t) => (
                    <polyline
                      key={t.id}
                      points={t.path.join(' ')}
                      stroke="#375dc7"
                      strokeWidth="4"
                      fill="none"
                      strokeLinejoin="round"
                    />
                  ))}
                </svg>
              )}
              {rows.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={'dg-dot ' + c.color}
                  aria-label={c.name}
                  title={c.town + ' · ' + c.name}
                  aria-pressed={active === c}
                  style={position(c.xy)}
                  onClick={() => select(c.id)}
                />
              ))}
              {routes &&
                trips.map((t) => (
                  <a
                    className="dg-car"
                    key={t.id}
                    href={'#dispatch/' + t.id}
                    style={position(along(t.path, tripPercent(t)))}
                    {...preview(t)}
                    aria-label={t.plate + ' 模拟轨迹'}
                  >
                    <Icon name="Truck" size={15} />
                    <span data-plate>{t.plate}</span>
                  </a>
                ))}
            </div>
          </div>
          <div className="dg-zoom">
            <button
              type="button"
              aria-label="放大东莞地图"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => scale(nextZoom(zoom, 0.5))}
            >
              ＋
            </button>
            <button
              type="button"
              aria-label="缩小东莞地图"
              disabled={zoom <= 1}
              onClick={() => scale(nextZoom(zoom, -0.5))}
            >
              −
            </button>
            <button type="button" aria-label="复位东莞地图" onClick={() => scale(1)}>
              <Icon name="Crosshair" size={16} />
            </button>
          </div>
          <a
            className="dg-credit"
            target="_blank"
            rel="noreferrer"
            href="https://www.openstreetmap.org/copyright"
          >
            © OpenStreetMap contributors · ODbL
          </a>
        </div>
        <div className="dg-side">
          <div className="dg-find">
            <input
              type="search"
              placeholder="搜索企业、编号或镇街"
              aria-label="搜索东莞企业"
              value={text}
              onChange={(e) => search(e.target.value)}
            />
            <select aria-label="企业筛选" value={type} onChange={(e) => filter(e.target.value)}>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="dg-count">
            <strong aria-live="polite">{rows.length} 家企业</strong>
            <button type="button" onClick={clear}>
              清除筛选
            </button>
          </div>
          {active ? (
            <>
              <article>
                <small>
                  {active.id}　{active.type}
                </small>
                <h3>{name(active.name)}</h3>
                <p>{[active.town, active.zone, active.industry].filter(Boolean).join(' · ')}</p>
                {active.longitude != null && (
                  <p>
                    {active.longitude.toFixed(5)}° E　{active.latitude.toFixed(5)}° N
                  </p>
                )}
                <div className="dg-values">
                  <span>
                    关联批次<b>{active.records.length}</b>
                  </span>
                  <span>
                    未办预警<b>{active.affected.length}</b>
                  </span>
                  {active.site && (
                    <span>
                      暂存液位<b>{active.site.level}%</b>
                    </span>
                  )}
                </div>
                <div className="dg-links">
                  <button
                    type="button"
                    onClick={() =>
                      showRecord(
                        companyRecord,
                        companies.find((c) => c.id === active.id),
                        context,
                      )
                    }
                  >
                    查看档案 ↗
                  </button>
                  {active.records.length > 0 && <a href={'#traceability/' + active.records[0].id}>追溯批次 ↗</a>}
                  {active.affected.length > 0 && (
                    <button type="button" onClick={() => context.alert(active.affected[0])}>
                      预警详情 ↗
                    </button>
                  )}
                </div>
              </article>
              <div className="dg-list">
                {rows.map((c) => (
                  <button type="button" key={c.id} aria-pressed={c === active} onClick={() => select(c.id)}>
                    <i className={c.color} />
                    <span>{name(c.name)}</span>
                    <small>{c.town}</small>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p role="status">未找到符合条件的企业</p>
          )}
        </div>
      </div>
      <footer>
        <span>东莞测试场景 · 道路与镇街来自开放地图，路线仅供演练</span>
        <a href="#water/pickup">收水联单 ↗</a>
        <a href="#balance/2026-11">11 月水量核对 ↗</a>
        <a href="#campus">调度预演 ↗</a>
      </footer>
    </section>
  )
}
