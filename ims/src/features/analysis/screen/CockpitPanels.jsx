import { useEffect, useRef } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { stages } from '../../logistics/domain/stages'
import { minutes } from '../../logistics/domain/period'
import { amount, compact, total, colors } from './screenData'
import { signed } from './dispatchContext'
import { DispatchCharts } from './DispatchCharts'
import { ForecastPanel, WaterPanel } from './Panels'
import { taskRecords, taskInStage, nextAction } from './taskCenterData'

const tabs = ['全部', '待审核', '待派车', '待交接', '待签收']
const step = { 已批准: '待预约', 待派车: '等待车辆匹配', 已派车: '等待现场交接', 在途: '运输交接' }
const byTime = (a, b) =>
  (a.slot || '未预约').localeCompare(b.slot || '未预约', 'en') || a.id.localeCompare(b.id)
const rank = ({ status, deadline }) => (deadline.rank < 2 ? deadline.rank : status === '待派车' ? 2 : 3)

function Todo({ scene, model, jobs, openTasks }) {
  const { todoTab, todoOrder } = scene.state
  const pending = taskRecords(
    jobs.filter((r) => !signed(r)),
    model.issues,
    model.today,
  )
  const list = pending
    .filter((r) => todoTab === '全部' || taskInStage(r, todoTab))
    .sort(todoOrder === '按时间' ? byTime : (a, b) => rank(a) - rank(b) || byTime(a, b))
  return (
    <section className="dw-card dw-todo">
      <h2>
        我的待办<small>{list.length} 项</small>
      </h2>
      <div className="dw-options">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === todoTab} onClick={() => scene.field('todoTab')(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="dw-sort">
        <span>排序</span>
        {['按优先级', '按时间'].map((t) => (
          <button key={t} aria-pressed={t === todoOrder} onClick={() => scene.field('todoOrder')(t)}>
            {t}
          </button>
        ))}
        <span>
          已超时 {list.filter((b) => rank(b) === 0).length} · 临近 {list.filter((b) => rank(b) === 1).length}
        </span>
      </div>
      <div className="dw-list" key={todoTab + todoOrder} data-scene-scroll="">
        {!list.length && <p className="ds-empty">当前范围没有待办</p>}
        {list.map((r) => (
          <button key={r.id} className="dw-ticket" onClick={() => openTasks({ id: r.id })}>
            <span>
              <b>{r.id}</b>
              <small data-state={r.status}>{r.status}</small>
            </span>
            <strong title={r.company + ' · ' + r.waste}>
              {compact(r.company)} · {r.waste} · {amount(r.amount)} 吨
            </strong>
            <span>
              {r.slot ? '预约 ' + (r.slot.startsWith(model.today) ? r.slot.slice(11) : r.slot) : '待选择时段'}{' '}
              · {r.driverNode || step[r.status]}
            </span>
            <span className={'dw-due ' + ['red', 'gold', 'aqua'][r.deadline.rank]}>
              {r.deadline.label}
              {r.deadline.rank < 2 && ' ' + Math.abs(r.deadline.minutes) + ' 分钟'}
            </span>
            <b>下一步　{nextAction(r)} →</b>
          </button>
        ))}
      </div>
    </section>
  )
}

function Capacity({ model, jobs, scene, openTasks }) {
  const online = model.fleet.filter((v) => v.status === '在线')
  const free = online.filter((v) => !model.trucks.some((t) => t.plate === v.plate) && v.expiry >= model.today)
  const slots = jobs
    .filter((r) => r.slot?.startsWith(model.today + ' '))
    .map((r) => minutes(r.slot))
    .filter(Boolean)
  const peak = [8, 10, 12, 14, 16]
    .map((hour) => ({
      time: String(hour).padStart(2, '0') + ':00–' + (hour + 2) + ':00',
      count: slots.filter(([a, b]) => a < (hour + 2) * 60 && b > hour * 60).length,
    }))
    .sort((a, b) => b.count - a.count)[0]
  return (
    <section className="dw-card dw-capacity">
      <h2>
        运力与预约<small>时段热区</small>
      </h2>
      <button className="dw-line" onClick={() => scene.enter('tasks', { fleet: '车队' })}>
        <span>车辆在线</span>
        <b>
          {online.length} / {model.fleet.length}
        </b>
      </button>
      <div className="dw-bar">
        <i style={{ width: (100 * online.length) / (model.fleet.length || 1) + '%' }} />
      </div>
      <button className="dw-line" onClick={() => openTasks({ time: '今日预约', stage: '' })}>
        <span>今日预约时段</span>
        <b>{peak.count ? peak.time + ' · ' + peak.count + ' 批' : '暂无预约'}</b>
      </button>
      <div className="dw-pairs">
        <span>
          已约日期<b>{peak.count ? model.today : '—'}</b>
        </span>
        <span title="在线、证照有效且无执行任务的车辆，派车时再校验适配性">
          剩余运力
          <b>
            {free.length} 辆 · {amount(total(free, 'capacity'))} 吨
          </b>
        </span>
      </div>
    </section>
  )
}

export function CockpitLeft(props) {
  return (
    <>
      {props.modules.fleet && <Todo {...props} />}
      {props.modules.water && <Capacity {...props} />}
    </>
  )
}

export function StageStrip({ jobs, openTasks }) {
  return (
    <nav aria-label="收运进度" className="dw-stages">
      {stages.slice(0, 5).map((stage) => {
        const items = jobs.filter((r) => r.status === stage)
        return (
          <button key={stage} onClick={() => openTasks({ stage })} data-stage={stage}>
            <span>{stage === '已批准' ? '待预约' : stage}</span>
            <span>
              <b>{items.length}</b> 批 · {amount(total(items, 'amount'))} 吨
            </span>
          </button>
        )
      })}
    </nav>
  )
}

function RiskList({ model, openRisk }) {
  return (
    <section className="dw-card dw-warnings">
      <h2>
        异常预警<small>{model.issues.length} 单待处理</small>
      </h2>
      <div className="dw-severity">
        {Object.entries(colors).map(([level, color]) => (
          <span className={color} key={level}>
            {level[0]}
            <b>{model.issues.filter((a) => a.level === level).length}</b>
          </span>
        ))}
      </div>
      <div className="dw-list" data-scene-scroll="">
        {model.issues.map((a) => (
          <button className="dw-alert" key={a.id} onClick={() => openRisk(a)}>
            <span>
              <strong>{a.type}</strong>
              <small className={colors[a.level]}>{a.status}</small>
            </span>
            <span>
              {model.byName.get(a.company)?.town || a.zone} · {compact(a.company)}
            </span>
          </button>
        ))}
        {!model.issues.length && <p className="ds-empty">没有未办预警</p>}
      </div>
      <button className="ds-btn" onClick={() => openRisk()}>
        进入监管中心 <Icon name="ArrowRight" size={13} />
      </button>
    </section>
  )
}

function Regions({ jobs, openTasks }) {
  const counts = new Map()
  for (const row of jobs) if (row.zone) counts.set(row.zone, 1 + (counts.get(row.zone) || 0))
  const ranked = [...counts].sort((a, b) => b[1] - a[1])
  return (
    <section className="dw-card dw-regions">
      <h2>
        区域分布<small>按任务数排名</small>
      </h2>
      <div className="dw-list" data-scene-scroll="">
        {ranked.map(([zone, count], i) => (
          <button key={zone} onClick={() => openTasks({ stage: '' }, zone)}>
            <small>{i + 1}</small>
            {zone}
            <span className="dw-bar">
              <i style={{ width: (100 * count) / ranked[0][1] + '%' }} />
            </span>
            <b>{count} 批</b>
          </button>
        ))}
        {!ranked.length && <p className="ds-empty">当前范围没有任务</p>}
      </div>
    </section>
  )
}

export function CockpitRight({ modules, scene, model, jobs, openTasks, openRisk }) {
  return (
    <>
      {modules.forecast && (
        <DispatchCharts {...{ jobs, model, openTasks }} period={scene.state.period} setPeriod={scene.field('period')} />
      )}
      {modules.risk && <RiskList {...{ model, openRisk }} />}
      {modules.forecast && <Regions {...{ jobs, openTasks }} />}
    </>
  )
}

const drawers = [
  ['risk', '风险工单', 'ShieldAlert'],
  ['forecast', '点位负荷', 'Gauge'],
  ['water', '废水转移', 'Droplets'],
  ['device', '设备监测', 'Activity'],
]

export function MapDrawers({ panel, drawer, setDrawer }) {
  const root = useRef(null)
  const { model, changeMode, focus } = panel
  useEffect(() => {
    if (!drawer) return
    const dismiss = (e) => {
      if (!root.current?.contains(e.target)) setDrawer('')
    }
    const escape = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      root.current?.querySelector('[aria-expanded=true]')?.focus({ preventScroll: true })
      setDrawer('')
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [drawer, setDrawer])
  return (
    <div className="dw-tray" ref={root}>
      <div className="dw-shortcuts">
        {drawers.map(([key, label, icon]) => (
          <button
            key={key}
            aria-label={label}
            title={label}
            aria-expanded={drawer === key}
            onClick={() => {
              if (drawer === key) return setDrawer('')
              changeMode(key)
              setDrawer(key)
            }}
          >
            <Icon name={icon} size={16} />
            {key === 'risk' && !!model.issues.length && <small>{model.issues.length}</small>}
          </button>
        ))}
      </div>
      {drawer && (
        <div className="dw-drawer">
          {drawer === 'risk' ? (
            <section className="ds-panel">
              <div className="ds-panel-head">
                <h2>风险工单</h2>
                <button aria-label="关闭风险工单" onClick={() => setDrawer('')}>
                  <Icon name="X" size={15} />
                </button>
              </div>
              <div className="ds-scroll">
                {model.issues.map((a) => (
                  <button className="ds-row" key={a.id} onClick={() => focus(a.company, '预警', a.id)}>
                    <div>
                      <strong>{a.type}</strong>
                      <small>{a.status}</small>
                    </div>
                    <p>
                      {a.id} · {compact(a.company)}
                    </p>
                  </button>
                ))}
                {!model.issues.length && <p className="ds-empty">没有未办工单</p>}
              </div>
            </section>
          ) : drawer === 'water' ? (
            <WaterPanel {...panel} />
          ) : (
            <ForecastPanel {...panel} mode={drawer} />
          )}
        </div>
      )}
    </div>
  )
}

export function MonitoringSummary({ model, openTasks, focus }) {
  return (
    <section className="ds-panel">
      <div className="ds-panel-head">
        <h2>关联核查</h2>
        <a href="#review">核查工单 →</a>
      </div>
      <div className="ds-scroll">
        {model.issues.map((issue) => (
          <div className="ds-record" key={issue.id}>
            <strong>
              {issue.id} · {issue.type}
            </strong>
            <p>{issue.reason}</p>
            <button onClick={() => focus(issue.company, '预警', issue.id)}>定位企业 →</button>
            {issue.batch && <button onClick={() => openTasks({ id: issue.batch })}>{issue.batch} →</button>}
          </div>
        ))}
        {!model.issues.length && <p className="ds-empty">没有未办工单</p>}
      </div>
    </section>
  )
}
