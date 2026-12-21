import { useEffect, useState } from 'react'
import { cityPoint } from '../../logistics/domain/roadNetwork.js'
import { Icon } from '../../../components/icons/Icon'
import { compact, amount, total, colors } from './screenData'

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

export function FleetPanel({
  hideModule,
  preview,
  model,
  mode,
  fleet,
  showFleet,
  focus,
  openTrip,
  changeMode,
  active,
  plan,
  draft,
}) {
  const { queue, trucks } = model
  const groups = mode === 'dispatch' ? draft : []
  function pick(next) {
    if (next === '待派车' && mode !== 'dispatch') changeMode('dispatch')
    showFleet(next)
  }
  return (
    <section className="ds-panel ds-fleet">
      <Head
        onHide={() => hideModule('fleet')}
        icon="Truck"
        title="车辆调度"
        count={model.fleet.length}
        href="dispatch"
      />
      <Tabs list={['执行中', '待派车', '车队']} value={fleet} onPick={pick} />
      <div className="ds-scroll" key={fleet}>
        {fleet === '执行中' &&
          (trucks.length ? (
            trucks.map((t) => (
              <button
                className="ds-row ds-trip"
                {...preview(t)}
                key={t.plate}
                onClick={() => openTrip(t)}
                aria-pressed={active === t.id}
              >
                <div>
                  <strong>{t.plate}</strong>
                  <Label color={t.status === '在途' ? 'blue' : 'violet'}>{t.status}</Label>
                </div>
                <p>
                  {compact(t.company)}
                  {t.records.length > 1 ? ' 等' + t.records.length + '批' : ''} → {compact(t.destination)}
                </p>
                <div className="ds-rate">
                  <Bar percent={t.percent} color={t.percent ? 'blue' : 'violet'} />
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
                  {queue.length} 批 · {amount(total(queue, 'amount'))} 吨
                </span>
                <a href="#dispatch/optimize">去派车 ↗</a>
              </div>
              {queue.map((r) => {
                const group = groups.find((g) => g.added.includes(r.id))
                return (
                  <button className="ds-row" key={r.id} onClick={() => focus(r.company, '批次', r.id)}>
                    <div>
                      <strong>{compact(r.company)}</strong>
                      <b>{amount(r.amount)} 吨</b>
                    </div>
                    <p>
                      {r.slot?.slice(11)} · {r.waste}
                    </p>
                    <p className="ds-suggest">
                      {group
                        ? '建议 ' + group.plate + ' · ' + group.eta[group.order.indexOf(r.id)] + ' 到达'
                        : plan?.feasible === false
                          ? '暂无可行方案'
                          : compact(r.destination)}
                    </p>
                  </button>
                )
              })}
            </>
          ) : (
            <Empty>暂无待派任务</Empty>
          ))}
        {fleet === '车队' &&
          model.fleet.map((v) => {
            const t = trucks.find((r) => r.plate === v.plate)
            const content = (
              <>
                <div>
                  <strong>{v.plate}</strong>
                  <Label color={v.status === '在线' ? 'aqua' : 'red'}>
                    {v.status} · {t?.status || '无执行批次'}
                  </Label>
                </div>
                <p>
                  {v.driver}　核载 {v.capacity} 吨　{t ? '当前 ' + amount(t.load) + ' 吨' : '无模拟定位'}
                </p>
              </>
            )
            return t ? (
              <button key={v.id} {...preview(t)} className="ds-row" onClick={() => openTrip(t)}>
                {content}
              </button>
            ) : (
              <div className="ds-row" key={v.id}>
                {content}
              </div>
            )
          })}
      </div>
    </section>
  )
}

export function WaterPanel({ hideModule, model, month, setMonth, totals, focus, mode, changeMode }) {
  const tickets = [...totals.waiting, ...totals.gaps]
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
                  {t.received != null ? '差 ' + amount(t.collected - t.received) : amount(t.collected)} 吨
                </b>
              </div>
              <p>
                {t.waterType} · {t.id}
              </p>
            </button>
          ))
        ) : (
          <Empty>本月无待接收或量差单</Empty>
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

export function ForecastPanel({ hideModule, model, mode, focus, changeMode, loadTab: tab, setLoadTab: set }) {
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
        href={devices ? 'devices' : 'forecast'}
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
              onClick={() => focus(r.name, devices ? '设备' : '概况')}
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
function TripDetail({ task, replay, seek }) {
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
      <a href={'#dispatch/' + task.id}>打开收运任务 ↗</a>
    </div>
  )
}
export function Details({ selection, company: r, task, focus, close, seek, replay, review, openTrip }) {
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
            {task && <TripDetail key={task.id} task={task} replay={replay} seek={seek} />}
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
                  <a href={'#trace/' + r.id}>企业关联批次 ↗</a>
                </div>
                {r.pending.map((t) => (
                  <button key={t.id} className="ds-row" onClick={() => focus(r.name, '批次', t.id)}>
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
                      <a href={'#weekly/' + s.id}>查看收运周计划 ↗</a>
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
                      <a href={'#trace/' + b.id}>追溯批次 ↗</a>
                      {['待派车', '已派车', '在途', '已签收', '已处置'].includes(b.status) && (
                        <a href={'#dispatch/' + b.id}>调度详情 ↗</a>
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
                        {d.indicator} {d.reading} {d.unit} · 对照值 {d.limit}
                      </p>
                    )}
                    <a
                      href={
                        ['project', 'weekly'].includes(d.kind)
                          ? '#weekly'
                          : '#' + (r.center ? 'outfall/' : 'water/') + d.id
                      }
                    >
                      查看记录 ↗
                    </a>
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
                      <a href="#alerts">预警工单 ↗</a>
                      {a.batch ? (
                        <a href={'#trace/' + a.batch}>追溯批次 ↗</a>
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
          {task && <TripDetail key={task.id} task={task} replay={replay} seek={seek} />}
          <p className="ds-empty">当前范围内没有对应企业档案</p>
        </div>
      )}
    </section>
  )
}
