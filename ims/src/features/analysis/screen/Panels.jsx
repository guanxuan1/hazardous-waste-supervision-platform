import { useEffect, useState } from 'react'
import { businessEnd } from '../../../router/audience'
import { cityPoint } from '../../logistics/domain/roadNetwork.js'
import { Icon } from '../../../components/icons/Icon'
import { compact, amount, total, colors } from './screenData'
import { waterDetail } from '../../shared/water/desk'
import { isManifest } from '../../shared/water/records'

function Head({ icon, title, count, href, onHide, children }) {
  return (
    <div className="ds-panel-head">
      <Icon name={icon} size={19} />
      <h2>{title}</h2>
      {count != null && <b>{count}</b>}
      {children}
      {href && (
        <a href={'#' + href} title={'打开' + title} aria-label={'打开' + title}>
          <Icon name="ArrowUpRight" size={17} />
        </a>
      )}
      {onHide && (
        <button
          className="ds-hide-module"
          aria-label={'隐藏' + title}
          title={'隐藏' + title + '，可在顶部「模块」中恢复'}
          onClick={onHide}
        >
          <Icon name="Minus" size={16} />
        </button>
      )}
    </div>
  )
}
function Tabs({ list, value, onPick }) {
  return (
    <div className="ds-tabs">
      {list.map((t) => (
        <button key={t} onClick={() => onPick(t)} aria-pressed={value === t}>
          {t}
        </button>
      ))}
    </div>
  )
}
function Empty({ children }) {
  return <p className="ds-empty">{children || '暂无相关记录'}</p>
}
function Bar({ percent, color = 'aqua' }) {
  return (
    <span className={'ds-meter ' + color}>
      <i style={{ width: Math.max(0, Math.min(100, percent)) + '%' }} />
    </span>
  )
}
function Label({ color, children }) {
  return <em className={'ds-tag ' + color}>{children}</em>
}

function Vehicles({ model, c, openBatch, preview, openTrip, vehicleFilter, setVehicleFilter }) {
  const { query, status } = vehicleFilter
  const search = (query) => setVehicleFilter({ query, status })
  const filter = (status) => setVehicleFilter({ query, status })
  const q = query.trim().toLowerCase()
  const list = model.fleet
    .map((v) => {
      const task = model.trucks.find((t) => t.plate === v.plate)
      const state = v.status !== '在线' ? '离线' : task?.status === '在途' ? '在途' : task ? '已派车' : '空闲'
      const rows = c.data.batches.filter((b) => b.plate === v.plate && (!model.zone || b.zone === model.zone))
      return { v, task, state, rows }
    })
    .filter(
      ({ v, state, rows }) =>
        (!status || status === state) &&
        [v.plate, v.driver, ...rows.map((b) => b.id)].join(' ').toLowerCase().includes(q),
    )
  return (
    <>
      <div className="ds-point-tools">
        <input
          type="search"
          aria-label="搜索车队"
          placeholder="车牌、司机或批次"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="车辆状态" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">全部车辆</option>
          {['在途', '已派车', '空闲', '离线'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {list.map(({ v, task, state, rows }) => {
        const content = (
          <>
            <div>
              <strong>{v.plate}</strong>
              <Label color={state === '离线' ? 'red' : 'aqua'}>
                {state} · {task?.records.length || 0} 批执行中
              </Label>
            </div>
            <p>
              {v.driver}　核载 {v.capacity} 吨　
              {task
                ? '当前 ' + amount(task.load) + ' 吨 · 剩余 ' + amount(v.capacity - task.load) + ' 吨'
                : '无模拟定位'}
            </p>
            {task && <Bar percent={(100 * task.load) / v.capacity} />}
          </>
        )
        return (
          <div key={v.id} className="ds-vehicle">
            {task ? (
              <button className="ds-row" {...preview(task)} onClick={() => openTrip(task)}>
                {content}
              </button>
            ) : (
              <div className="ds-row">{content}</div>
            )}
            {rows.length > 0 && (
              <details open={!!q && rows.some((b) => b.id.toLowerCase().includes(q))}>
                <summary>同车批次与历史记录 · {rows.length} 批</summary>
                {rows.map((b) => (
                  <button key={b.id} className="ds-stop" onClick={() => openBatch(b)}>
                    {b.id} · {b.status} →
                  </button>
                ))}
              </details>
            )}
          </div>
        )
      })}
      {!list.length && <Empty>暂无匹配车辆</Empty>}
    </>
  )
}

export function FleetPanel({
  vehicleFilter,
  setVehicleFilter,
  startPlan,
  appointments,
  openBatch,
  selected,
  setIds,
  c,
  changeView,
  hideModule,
  preview,
  model,
  mode,
  fleet,
  showFleet,
  openTrip,
  changeMode,
  active,
}) {
  const { queue, trucks } = model
  const shortcut = businessEnd(c.current ?? c.role) === '处置企业端' ? '司机任务反馈' : '收运预约'
  function pick(next) {
    if (next === '待派车' && mode !== 'dispatch') changeMode('dispatch')
    if (next !== '待派车' && mode === 'dispatch') changeMode('overview')
    showFleet(next)
  }
  return (
    <section className="ds-panel ds-fleet">
      <Head onHide={() => hideModule('fleet')} icon="Truck" title="车辆调度" count={model.fleet.length}>
        <button className="ds-inline-link" onClick={() => changeView(shortcut)}>
          {shortcut}
        </button>
      </Head>
      <Tabs list={['执行中', '待派车', '待预约', '车队']} value={fleet} onPick={pick} />
      <div className="ds-scroll" key={fleet}>
        {fleet === '待预约' &&
          (appointments.length ? (
            appointments.map((r) => (
              <button
                key={r.id}
                className="ds-row"
                aria-pressed={active === r.id}
                onClick={() => openBatch(r)}
              >
                <div>
                  <strong>{compact(r.company)}</strong>
                  <b>{amount(r.amount)} 吨</b>
                </div>
                <p>
                  {r.id} · {r.waste}
                </p>
                <p className="ds-suggest">{c.can('企业经办人', '调度员') ? '预约收运' : '待预约'} →</p>
              </button>
            ))
          ) : (
            <Empty>暂无已批准待预约批次</Empty>
          ))}
        {fleet === '执行中' &&
          (trucks.length ? (
            trucks.map((t) => (
              <button
                className="ds-row ds-trip"
                data-status={t.status}
                {...preview(t)}
                key={t.plate}
                onClick={() => openTrip(t)}
                aria-pressed={active === t.id}
              >
                <div>
                  <svg
                    className="dc-truck"
                    viewBox="0 0 50 28"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.55"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 21V4h27v17H15m-8 0H3m27-13h9l7 8v5h-4m-8 0h-4m4-10h4l4 5h-8zM3 17h27M7 7v7m5-7v7m5-7v7m5-7v7m5-7v7" />
                    <circle cx="11" cy="21" r="3.5" />
                    <circle cx="38" cy="21" r="3.5" />
                  </svg>
                  <strong>{t.plate}</strong>
                  <Label color={t.status === '在途' ? 'blue' : 'violet'}>{t.status}</Label>
                </div>
                <p>
                  {compact(t.company)}
                  {t.records.length > 1 ? ' 等' + t.records.length + '批' : ''} → {compact(t.destination)}
                </p>
                <div className="ds-rate">
                  <Bar percent={t.percent} color={t.status === '在途' ? 'aqua' : 'violet'} />
                  <span>{t.percent}%</span>
                  <b>{amount(t.load)} 吨</b>
                </div>
              </button>
            ))
          ) : (
            <Empty>当前没有执行车辆</Empty>
          ))}
        {fleet === '待派车' &&
          (queue.length ? (
            <>
              <div className="ds-callout">
                <span>
                  已选 {selected.length}/{queue.length} 批 · {amount(total(selected, 'amount'))} 吨
                </span>
                <button onClick={() => setIds(selected.length === queue.length ? [] : null)}>
                  {selected.length === queue.length ? '清空' : '全选'}
                </button>
                <button onClick={() => startPlan()} disabled={!selected.length}>
                  预演
                </button>
              </div>
              {queue.map((r) => {
                return (
                  <div className="ds-pickrow" key={r.id}>
                    <input
                      type="checkbox"
                      aria-label={'勾选 ' + r.id}
                      checked={selected.includes(r)}
                      onChange={(e) =>
                        setIds(
                          e.target.checked
                            ? [...selected.map((b) => b.id), r.id]
                            : selected.filter((b) => b.id !== r.id).map((b) => b.id),
                        )
                      }
                    />
                    <button className="ds-row" aria-pressed={active === r.id} onClick={() => openBatch(r)}>
                      <div>
                        <strong>{compact(r.company)}</strong>
                        <b>{amount(r.amount)} 吨</b>
                      </div>
                      <p>
                        {r.slot?.slice(11)} · {r.waste}
                      </p>
                      <p className="ds-suggest">{compact(r.destination)}</p>
                    </button>
                  </div>
                )
              })}
            </>
          ) : (
            <Empty>暂无待派任务</Empty>
          ))}
        {fleet === '车队' && (
          <Vehicles
            vehicleFilter={vehicleFilter}
            setVehicleFilter={setVehicleFilter}
            model={model}
            c={c}
            openBatch={openBatch}
            preview={preview}
            openTrip={openTrip}
          />
        )}
      </div>
    </section>
  )
}

export function WaterPanel({ hideModule, model, month, setMonth, totals, focus, mode, changeMode }) {
  const tickets = [...totals.waiting, ...totals.gaps, ...totals.matched]
  const estimated = model.waterOutlook.filter((row) => row.pickupWeekT != null)
  return (
    <section className="ds-panel ds-water">
      <Head onHide={() => hideModule('water')} icon="Droplets" title="废水转移" href={'balance/' + month}>
        <select
          value={month}
          aria-label="选择水量月份"
          onChange={(e) => {
            setMonth(e.target.value)
            changeMode('water')
          }}
        >
          {model.months.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </Head>
      <button
        className="ds-pair"
        onClick={() => changeMode('water')}
        aria-label="在地图查看废水转移"
        aria-pressed={mode === 'water'}
      >
        <span>
          实际收运 · 吨<b>{amount(totals.inflow)}</b>
        </span>
        <Icon name="ArrowRight" size={18} />
        <span>
          中心接收 · 吨<b>{amount(totals.received)}</b>
        </span>
      </button>
      <div className="ds-water-status">
        <span>
          待接收 <b>{totals.waiting.length}</b> 单
        </span>
        <span>
          联单量差 <b>{totals.gaps.length}</b> 单
        </span>
      </div>
      <div className="ds-scroll">
        {model.waterOutlook.length > 0 && (
          <a className="ds-row dw-water-next" href="#balance" title="按业务日次日起七天，查看各企业近月收运记录与测算依据">
            <div><strong>未来 7 日收运参考</strong><b>{estimated.length ? amount(total(estimated, 'pickupWeekT')) + ' 吨' : '待核对'}</b></div>
            <p>{estimated.length}/{model.waterOutlook.length} 家可测算 · 查看企业月报依据 →</p>
          </a>
        )}
        {tickets.length ? (
          tickets.map((t) => (
            <button
              key={t.id}
              className="ds-row"
              onClick={() => {
                changeMode('water')
                focus(t.company, '废水', t.id)
              }}
            >
              <div>
                <strong>{compact(t.company)}</strong>
                <b>
                  {t.received == null ? '收运 '+amount(t.collected) : t.received===t.collected ? '接收 '+amount(t.received) : '差 ' + amount(t.collected - t.received)} 吨
                </b>
              </div>
              <p>
                {t.waterType} · {t.id}
              </p>
            </button>
          ))
        ) : (
          <Empty>本月暂无收运或接收记录</Empty>
        )}
      </div>
    </section>
  )
}

export function RiskPanel({ hideModule, model, focus, risk, setRisk, changeMode }) {
  const items = model.issues.filter((a) => risk === '全部' || risk === a.level)
  function pick(value) {
    changeMode('risk')
    setRisk(value)
  }
  return (
    <section className="ds-panel ds-risk">
      <Head
        onHide={() => hideModule('risk')}
        icon="ShieldAlert"
        title="风险工单"
        count={model.issues.length}
        href="alerts"
      />
      <div className="ds-severity">
        {['全部', '高风险', '中风险', '低风险'].map((r) => (
          <button key={r} aria-pressed={risk === r} className={colors[r] || 'aqua'} onClick={() => pick(r)}>
            {r === '全部' ? r : r[0]}{' '}
            <b>{model.issues.filter((a) => r === '全部' || a.level === r).length}</b>
          </button>
        ))}
      </div>
      <div className="ds-scroll" key={risk}>
        {items.length ? (
          items.map((a) => (
            <button key={a.id} className="ds-row ds-case" onClick={() => focus(a.company, '预警', a.id)}>
              <div>
                <Label color={colors[a.level]}>{a.level[0]}</Label>
                <strong>{a.type}</strong>
                <small>{a.status}</small>
              </div>
              <p>
                {model.byName.get(a.company)?.town} · {compact(a.company)}
              </p>
            </button>
          ))
        ) : (
          <Empty>没有未办结工单</Empty>
        )}
      </div>
    </section>
  )
}

export function ForecastPanel({
  openSite,
  hideModule,
  model,
  mode,
  focus,
  changeMode,
  loadTab: tab,
  setLoadTab: set,
}) {
  const devices = mode === 'device'
  const sorted = model.rows
    .filter((c) => (devices ? c.hardware.length : !c.center))
    .sort((a, b) =>
      devices ? b.offline.length - a.offline.length : tab === '液位' ? b.level - a.level : b.week - a.week,
    )
  const max = devices ? 1 : tab === '液位' ? 100 : Math.max(...sorted.map((r) => r.week || 0), 1)
  return (
    <section className="ds-panel ds-forecast">
      <Head
        onHide={() => hideModule('forecast')}
        icon={devices ? 'Activity' : 'Gauge'}
        title={devices ? '设备监测' : '点位负荷'}
        href={devices ? 'devices' : undefined}
      >
        {!devices && (
          <Tabs
            list={['液位', '周预测']}
            value={tab}
            onPick={(t) => {
              set(t)
              changeMode('forecast')
            }}
          />
        )}
      </Head>
      {!devices && (
        <div className="dc-forecast-links">
          <button className="ds-forecast-link" onClick={() => openSite()}>
            <Icon name="ChartSpline" size={15} />
            需求预测
          </button>
          <button onClick={() => openSite(undefined, true)}>
            <Icon name="CalendarDays" size={15} />
            收运周计划
          </button>
        </div>
      )}
      <div className="ds-scroll" key={devices ? 'devices' : tab}>
        {sorted.map((r) => {
          const v = tab === '液位' ? r.level : r.week
          const color = devices
            ? r.offline.length
              ? 'red'
              : 'aqua'
            : tab !== '液位'
              ? 'cyan'
              : r.level >= 85
                ? 'red'
                : r.level >= 70
                  ? 'gold'
                  : 'aqua'
          return (
            <button
              key={r.id}
              className="ds-row ds-load"
              onClick={() =>
                !devices && r.estimates.length
                  ? openSite(r.estimates[0].siteId)
                  : focus(r.name, devices ? '设备' : '概况')
              }
            >
              <div>
                <strong>{compact(r.name)}</strong>
                <b className={color}>
                  {devices
                    ? r.offline.length
                      ? '离线 ' + r.offline.length + ' 台'
                      : '全部在线'
                    : v == null
                      ? '样本不足'
                      : amount(v) + (tab === '液位' ? '%' : ' 吨')}
                </b>
              </div>
              <Bar
                percent={
                  devices
                    ? (100 * (r.hardware.length - r.offline.length)) / r.hardware.length
                    : (v * 100) / max
                }
                color={color}
              />
            </button>
          )
        })}
        {!sorted.length && <Empty />}
      </div>
    </section>
  )
}

function Records({ rows, active, render }) {
  if (!rows.length) return <Empty />
  return [...rows]
    .sort((a, b) => Number(b.id === active) - Number(a.id === active))
    .map((r) => (
      <div className={'ds-record' + (active === r.id ? ' chosen' : '')} key={r.id}>
        {render(r)}
      </div>
    ))
}
function Metric({ name, value }) {
  return (
    <div className="ds-fact">
      <span>{name}</span>
      <b>{value ?? '—'}</b>
    </div>
  )
}
export function TripDetail({ task, replay, seek, openBatch }) {
  const { plan, plate } = task
  const pct = replay?.plate === plate ? replay.percent : task.percent
  const [playing, play] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(
      () => seek((prev) => ({ plate, percent: Math.min(100, (prev?.percent ?? task.percent) + 1) })),
      150,
    )
    return () => clearInterval(timer)
  }, [playing, task.percent, plate, seek])
  useEffect(() => {
    if (pct >= 100) play(false)
  }, [pct])
  const start = () => {
    if (pct >= 100) seek({ plate, percent: 0 })
    play(!playing)
  }
  return (
    <div className="ds-record chosen">
      <div>
        <strong>{plate}</strong>
        <Label color="blue">{task.kind === 'history' ? '历史回放' : task.status}</Label>
      </div>
      <p>
        {task.driver}　{amount(task.load)} / {task.vehicle?.capacity ?? '—'} 吨
      </p>
      <p>{plan?.order.map(compact).join(' → ') || '无坐标，无法展示路线'}</p>
      {plan && (
        <>
          <p>
            预计 {plan.km.toFixed(1)} 公里 · 行驶 {plan.mins} 分钟
            {task.status === '在途' && <> · 预计还需 {Math.ceil((plan.mins * (100 - pct)) / 100)} 分钟</>}
          </p>
          <input
            type="range"
            min="0"
            max="100"
            aria-label="预览车辆位置"
            value={pct}
            onChange={(e) => {
              play(false)
              seek({ plate, percent: +e.target.value })
            }}
          />
          <div>
            <small>模拟进度 {pct}%</small>
            <button onClick={start}>{playing ? '暂停轨迹' : '播放轨迹'}</button>
            <button
              onClick={() => {
                play(false)
                seek(null)
              }}
            >
              恢复位置
            </button>
          </div>
        </>
      )}
      {openBatch && <button onClick={() => openBatch(task)}>打开收运任务 →</button>}
    </div>
  )
}
export function Details({
  c,
  openBatch,
  openSite,
  openWater,
  selection,
  company: r,
  task,
  focus,
  close,
  seek,
  replay,
  review,
  openTrip,
}) {
  const tab = selection.tab
  const active = selection.id
  return (
    <section className="ds-panel ds-details">
      <Head icon="MapPin" title={r ? compact(r.name) : '任务详情'}>
        <button onClick={close} aria-label="关闭详情">
          <Icon name="X" size={18} />
        </button>
      </Head>
      {r ? (
        <>
          <div className="ds-location">
            {[r.town, r.zone, r.type].filter(Boolean).join(' · ')}
            <small>{r.id}</small>
          </div>
          <Tabs
            list={['概况', '批次', '废水', '设备', '预警']}
            value={tab}
            onPick={(k) => focus(r.name, k)}
          />
          <div className="ds-scroll" key={r.id + tab + active}>
            {task && (
              <TripDetail openBatch={openBatch} key={task.id} task={task} replay={replay} seek={seek} />
            )}
            {tab === '概况' && (
              <>
                <div className="ds-facts">
                  <Metric name="危废批次" value={r.batch.length} />
                  <Metric name="未办预警" value={r.alarms.length} />
                  <Metric name="废水联单" value={r.water.length} />
                  <Metric name="关联设备" value={r.hardware.length} />
                  {r.center ? (
                    <>
                      <Metric
                        name="已签收待处置"
                        value={r.batch.filter((b) => b.status === '已签收').length + ' 批'}
                      />
                      <Metric name="已处置" value={amount(total(r.batch, 'disposed')) + ' 吨'} />
                    </>
                  ) : (
                    <>
                      <Metric name="最高液位" value={r.level == null ? '—' : r.level + '%'} />
                      <Metric name="周预测" value={r.week == null ? '样本不足' : amount(r.week) + ' 吨'} />
                    </>
                  )}
                </div>
                <div className="ds-record">
                  <strong>{r.industry || r.type}</strong>
                  {r.address && <p>{r.address}</p>}
                  {r.longitude != null && (
                    <p>
                      {r.longitude.toFixed(5)}° E　{r.latitude.toFixed(5)}° N
                    </p>
                  )}
                  <p>
                    档案 {r.status} · {r.staff.length} 人 · {r.reagents.length} 条试剂记录
                  </p>
                  <button onClick={() => focus(r.name, '批次')}>企业关联批次 →</button>
                </div>
                {r.pending.map((t) => (
                  <button key={t.id} className="ds-row" onClick={() => openBatch(t)}>
                    {t.id} · 待派 {amount(t.amount)} 吨 →
                  </button>
                ))}
                {r.trips.map((t) => (
                  <button key={t.plate} className="ds-row" onClick={() => openTrip(t)}>
                    {t.plate} · {t.status} · 查看路线 →
                  </button>
                ))}
                {r.labs.map((s) => {
                  const forecast = r.estimates.find((e) => e.siteId === s.id)
                  return (
                    <div className="ds-record" key={s.id}>
                      <strong>{s.name}</strong>
                      <p>
                        {s.code}　{s.storage}　{s.capacity} 吨
                      </p>
                      <p>
                        液位 {s.level}%　用水 {s.water} m³
                      </p>
                      <Bar percent={s.level} color={s.level >= 85 ? 'red' : 'aqua'} />
                      <p>
                        {forecast?.recommendation} · {forecast?.basis}
                      </p>
                      <button onClick={() => openSite(s.id)}>需求预测与收运周计划 →</button>
                    </div>
                  )
                })}
                <div className="ds-record">
                  <strong>关联合同 · {r.agreements.length}</strong>
                  {r.agreements.map((c) => (
                    <p key={c.id}>
                      {compact(r.center ? c.company : c.destination)} · {c.status} · {c.expiry}
                    </p>
                  ))}
                </div>
              </>
            )}
            {tab === '批次' && (
              <Records
                rows={r.batch}
                active={active}
                render={(b) => (
                  <>
                    <div>
                      <strong>{b.id}</strong>
                      <Label color="blue">{b.status}</Label>
                    </div>
                    <p>
                      {b.waste} · {amount(b.amount)} 吨 · {b.date}
                    </p>
                    <p>
                      {compact(b.company)} → {compact(b.destination) || '待定'}
                    </p>
                    {b.plate && (
                      <p>
                        {b.plate}　{b.driver}
                      </p>
                    )}
                    {b.slot && <p>{b.slot}</p>}
                    <p>
                      {b.manifest}　{b.receipt}
                    </p>
                    {['已签收', '已处置'].includes(b.status) &&
                      cityPoint(b.company) != null &&
                      cityPoint(b.destination) != null &&
                      task?.id !== b.id && (
                        <button className="ds-review" onClick={() => review(b)}>
                          在地图回放 {b.id}
                        </button>
                      )}
                    <div>
                      <button onClick={() => c.detail(b.id)}>追溯批次</button>
                      {['已批准', '待派车', '已派车', '在途', '已签收', '已处置'].includes(b.status) && (
                        <button onClick={() => openBatch(b)}>
                          {b.status === '已批准' ? '收运预约' : '调度详情'} →
                        </button>
                      )}
                    </div>
                  </>
                )}
              />
            )}
            {tab === '废水' && (
              <Records
                rows={[...r.water, ...r.docs.filter((d) => d.kind !== 'pickup')]}
                active={active}
                render={(d) => (
                  <>
                    <div>
                      <strong>{d.name}</strong>
                      <Label color="cyan">{d.status}</Label>
                    </div>
                    <p>
                      {d.id} · {d.period || d.day || d.date}
                    </p>
                    {d.waterType && (
                      <p>
                        {d.waterType}　{compact(r.center ? d.company : d.destination)}
                      </p>
                    )}
                    {d.amount != null && <p>登记 {amount(d.amount)} 吨</p>}
                    {d.kind === 'pickup' && (
                      <>
                        {d.manifestNo && <p>联单号 {d.manifestNo}</p>}
                        <p>
                          收运 {amount(d.collected)} 吨 · 接收 {amount(d.received)} 吨
                        </p>
                        {d.received != null && d.collected != null && (
                          <p>量差 {amount(d.collected - d.received)} 吨</p>
                        )}
                        {d.plate && (
                          <p>
                            {d.plate} · {d.driver}
                          </p>
                        )}
                      </>
                    )}
                    {d.kind === 'monthly' && (
                      <p>
                        产生 {d.generated} 吨 · 期末 {d.closing} 吨
                      </p>
                    )}
                    {d.kind === 'outlet' && (
                      <p>
                        处理 {d.treated} 吨 · 回用 {d.reuse} 吨 · 排放 {d.discharged} 吨
                      </p>
                    )}
                    {d.kind === 'quality' && (
                      <p>
                          {d.indicators?.length ? d.year+' 年 · '+d.indicators.length+' 项指标' : d.indicator+' '+d.reading+' '+d.unit+' · 对照值 '+d.limit}
                      </p>
                    )}
                    {['project', 'weekly'].includes(d.kind) ? (
                      <button onClick={() => openSite(d.source, true)}>查看周计划 →</button>
                    ) : d.kind === 'pickup' ? (
                      <>
                        <button onClick={() => openWater('pickup', d.id)}>
                          {d.mine ? d.taskLabel : '查看申请'} →
                        </button>
                        {isManifest(d) && <button onClick={() => openWater('manifest', d.id)}>查看联单 →</button>}
                        <button onClick={() => openWater('evidence', d.id)}>核对凭证与回执 →</button>
                      </>
                    ) : (
                      <button onClick={() => waterDetail(c, d)}>查看记录 →</button>
                    )}
                  </>
                )}
              />
            )}
            {tab === '设备' && (
              <Records
                rows={r.hardware}
                active={active}
                render={(d) => (
                  <>
                    <div>
                      <strong>{d.name}</strong>
                      <Label color={d.status === '在线' ? 'aqua' : 'red'}>{d.status}</Label>
                    </div>
                    <p>
                      {d.id} · {d.site}
                    </p>
                    <p>
                      {d.type}　{d.reading}
                      {d.unit}　校准 {d.calibration || '—'}
                    </p>
                  </>
                )}
              />
            )}
            {tab === '预警' && (
              <Records
                rows={r.alarms}
                active={active}
                render={(a) => (
                  <>
                    <div>
                      <strong>{a.type}</strong>
                      <Label color={colors[a.level]}>{a.level}</Label>
                    </div>
                    <p>
                      {a.id} · {a.status} · {a.date}
                    </p>
                    <p>{a.reason}</p>
                    {a.owner && <p>处理人 {a.owner}</p>}
                    <div>
                      <button onClick={() => c.alert(a)}>预警工单 →</button>
                      {a.batch ? (
                        <button onClick={() => c.detail(a.batch)}>追溯批次 →</button>
                      ) : a.source?.startsWith('YW-') ? (
                        <button onClick={() => focus(r.name, '废水', a.source)}>关联联单 →</button>
                      ) : null}
                    </div>
                  </>
                )}
              />
            )}
          </div>
        </>
      ) : (
        <div className="ds-scroll">
          {task && <TripDetail openBatch={openBatch} key={task.id} task={task} replay={replay} seek={seek} />}
          <p className="ds-empty">当前范围内没有对应企业档案</p>
        </div>
      )}
    </section>
  )
}
