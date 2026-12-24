import { Icon } from '../../../components/icons/Icon'
import { driverNext } from '../../logistics/actions/driver'
import { stages, workflow } from '../../logistics/domain/stages'
import { activeTask, driverSteps, matchesStage } from './dispatchContext'
import { amount, compact, total, routeColor } from './screenData'
import { PlanCheck } from './TaskCards'

const queues = {
  tasks: ['ClipboardList', '收运任务'],
  booking: ['CalendarDays', '预约队列'],
  routes: ['Truck', '派车与跟踪'],
  driver: ['Navigation', '司机执行队列'],
  handover: ['Scale', '交接与签收'],
}

export function TaskQueue({ view, taskFilter, active, openBatch, selected, setIds }) {
  const [icon, title] = queues[view]
  const rows = [...taskFilter.rows].sort(
    (a, b) =>
      stages.indexOf(a.status) - stages.indexOf(b.status) || (a.slot || '').localeCompare(b.slot || ''),
  )
  const picks = selected.map((r) => r.id)
  return (
    <section className="ds-panel ds-task-queue">
      <div className="ds-panel-head">
        <Icon name={icon} size={17} />
        <h2>{title}</h2>
        <b>{rows.length}</b>
      </div>
      <div className="ds-scroll">
        {rows.map((r) => {
          const next =
            view === 'driver' && activeTask(r) ? driverNext(r) : workflow[r.status]?.[1] || '查看回单'
          return (
            <div className="ds-queue-item" key={r.id}>
              {view === 'routes' && <PlanCheck row={r} picks={picks} setIds={setIds} />}
              <button className="ds-row" aria-pressed={active === r.id} onClick={() => openBatch(r)}>
                <div>
                  <strong>{view === 'driver' ? r.driver + ' · ' + r.plate : compact(r.company)}</strong>
                  <em className={'ds-tag ' + (r.exception ? 'red' : 'aqua')}>
                    {r.exception ? '异常' : r.status}
                  </em>
                </div>
                <p>
                  {r.id} · {amount(r.amount)} 吨
                </p>
                <p>
                  {view === 'driver' ? compact(r.company) : r.slot || r.site} · <b>{next} →</b>
                </p>
              </button>
            </div>
          )
        })}
        {!rows.length && <p className="ds-empty">当前范围没有匹配任务</p>}
      </div>
    </section>
  )
}

export function TaskSummary({ view, taskFilter, list, setList, model, openBatch, c, startPlan, selected }) {
  const { rows, matching, statuses } = taskFilter
  const driver = view === 'driver'
  const steps = driver ? driverSteps : stages.filter((s) => statuses.includes(s))
  const alerts = model.issues.flatMap((issue) => {
    const row = rows.find((b) => b.id === issue.batch || b.id === issue.source)
    return row ? [{ issue, row }] : []
  })
  return (
    <section className="ds-panel ds-task-summary">
      <div className="ds-panel-head">
        <Icon name="ChartSpline" size={17} />
        <h2>{driver ? '反馈节点' : '任务分布'}</h2>
      </div>
      <div className="ds-scroll">
        <div className="ds-work-summary">
          <b>筛选 {rows.length} 批</b>
          <span>申报 {amount(total(rows, 'amount'))} 吨</span>
        </div>
        {steps.map((step, i) => {
          const group = matching.filter((r) => matchesStage(r, step))
          const pressed = (driver ? list.node : list.stage) === step
          return (
            <button
              key={step}
              className="ds-row"
              aria-pressed={pressed}
              onClick={() =>
                setList({
                  ...list,
                  node: driver && !pressed ? step : '',
                  stage: !driver && !pressed ? step : '',
                })
              }
            >
              <div>
                <strong>{step === '已批准' ? '待预约' : step}</strong>
                <span>
                  {group.length} 批 · {amount(total(group, 'amount'))} 吨
                </span>
              </div>
              <div className="ds-load-bar">
                <i
                  style={{
                    background: routeColor(i),
                    width: (100 * group.length) / (matching.length || 1) + '%',
                  }}
                />
              </div>
            </button>
          )
        })}
        {view === 'routes' && (
          <button className="ds-link" disabled={!selected.length} onClick={() => startPlan()}>
            <Icon name="Route" size={15} /> 进入沙盘预演 · {selected.length} 批 →
          </button>
        )}
        <div className="ds-record">
          <div>
            <strong>关联预警</strong>
            <span>{alerts.length} 单</span>
          </div>
          {alerts.map(({ issue, row }) => (
            <button className="ds-stop" key={issue.id} onClick={() => openBatch(row)}>
              {row.id} · {issue.type} →
            </button>
          ))}
          {!alerts.length && <p>当前筛选的批次无未办预警</p>}
        </div>
        <p className="ds-muted">{c.role || '访客'} · 选择批次查看记录与可办操作</p>
      </div>
    </section>
  )
}
