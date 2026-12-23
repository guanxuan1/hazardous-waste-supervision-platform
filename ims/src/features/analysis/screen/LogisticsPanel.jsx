import { Icon } from '../../../components/icons/Icon'
import { canProcess, workflow } from '../../logistics/domain/stages'
import { vehicleLoad } from '../../logistics/components/VehicleLoad'
import { canCombine } from '../../logistics/domain/vehiclePlans'
import { offerAssignment } from '../../logistics/actions/assignment'
import { driverNext, driverRecord } from '../../logistics/actions/driver'
import { openReceipt } from '../../logistics/actions/receipt'
import { confirmPlan } from '../../logistics/actions/confirmPlan'
import { batchPlan } from '../../logistics/domain/batchPlan'
import { amount, compact, total, routeColor } from './screenData'
import { TripDetail } from './Panels'

export function WorkPanel({ title, icon = 'ClipboardList', close, children, footer }) {
  return (
    <section className="ds-panel ds-details ds-work">
      <div className="ds-panel-head">
        <Icon name={icon} size={17} />
        <h2>{title}</h2>
        <button onClick={close} aria-label="关闭详情">
          <Icon name="X" size={18} />
        </button>
      </div>
      <div className="ds-scroll">{children}</div>
      {footer && <div className="ds-work-foot">{footer}</div>}
    </section>
  )
}

export function PlanPanel({
  c,
  selected,
  output,
  planError,
  metric,
  choose,
  close,
  setIds,
  openBatch,
  highlight,
  setHighlight,
  retry,
}) {
  const { plans, blocked } = output ? batchPlan(c, selected, output) : { plans: [], blocked: [] }
  const plan = plans[metric]
  const canConfirm = plan?.feasible && !blocked.length && selected.length && c.can('调度员')
  const ids = selected.map((b) => b.id).sort()
  function confirm() {
    confirmPlan(c, plan, { apply: () => c.act('adoptPlan', 'batches', '', { ids, metric: plan.metric }) })
  }
  return (
    <WorkPanel
      title="调度沙盘"
      icon="Route"
      close={close}
      footer={
        canConfirm ? (
          <button className="ds-run" onClick={confirm}>
            核对并派车 · {selected.length} 批
          </button>
        ) : (
          <small>
            {!selected.length
              ? '请勾选待派任务'
              : !c.can('调度员')
                ? '只读预演 · 调度员可确认派车'
                : planError
                  ? '重新加载后核对方案'
                  : plan
                    ? '请先处理未分配任务'
                    : '正在计算建议方案…'}
          </small>
        )
      }
    >
      <div className="ds-work-summary">
        <b>已选 {selected.length} 批</b>
        <span>待派 {amount(total(selected, 'amount'))} 吨</span>
      </div>
      {planError && (
        <p className="ds-warning">
          {planError} <button onClick={retry}>重试</button>
        </p>
      )}
      {!!plans.length && (
        <div className="ds-plans">
          {plans.map((p, i) => (
            <button key={p.metric} aria-pressed={i === metric} onClick={() => choose(i)}>
              <b>{i ? '时间优先' : '里程优先'}</b>
              {p.feasible ? (
                <span>
                  {p.km.toFixed(1)} 公里
                  <br />
                  {p.mins} 分钟
                </span>
              ) : (
                '不可行'
              )}
            </button>
          ))}
        </div>
      )}
      {plan?.limited && <p className="ds-warning">已达到搜索上限，仅展示搜索范围内的结果。</p>}
      {plan?.feasible && (
        <>
          <p className="ds-muted">
            共 {plan.groups.length} 辆，含已有任务载重{' '}
            {amount(plan.groups.reduce((n, g) => n + g.trip.loadT, 0))} 吨。各车合计用时，每批作业按 10
            分钟估算。
          </p>
          {plan.groups.map(({ vehicle, rows, trip }, i) => {
            const { plate, driver, capacity, volume } = vehicle
            const used = total(trip.stops, 'volume')
            return (
              <article className={'ds-car-plan' + (highlight === plate ? ' selected' : '')} key={plate}>
                <button
                  className="ds-turn"
                  aria-pressed={highlight === plate}
                  onClick={() => setHighlight(highlight === plate ? '' : plate)}
                >
                  <strong>
                    <i className="ds-swatch" style={{ background: routeColor(i) }} />
                    {plate} · {driver}
                  </strong>
                  <span>{rows.length} 批待派</span>
                </button>
                <div className="ds-load-bar">
                  <i
                    style={{
                      width: Math.min(100, (trip.loadT * 100) / capacity) + '%',
                      background: routeColor(i),
                    }}
                  />
                </div>
                <p>
                  载重 {amount(trip.loadT)} / {capacity} 吨 ·{' '}
                  {volume ? (used ? amount(used) + ' / ' : '核定 ') + volume + ' m³' : '容积未登记'}
                </p>
                <p>
                  {trip.km.toFixed(1)} 公里 · {trip.mins} 分钟（含作业 {trip.service} 分钟）
                </p>
                <p>
                  {trip.volumeChecked ? '已校验容积' : '批次未登记体积，未校验容积'} ·{' '}
                  {compact(rows[0].destination)}
                </p>
                {trip.stops.map((b, j) => (
                  <button key={b.id} className="ds-stop" onClick={() => openBatch(b)}>
                    <span>
                      {trip.eta[j]}　{compact(b.company)}
                    </span>
                    <span>{b.status === '待派车' ? b.id.slice(-3) : '已配载'}</span>
                  </button>
                ))}
              </article>
            )
          })}
        </>
      )}
      {blocked.map(({ row, reason }) => (
        <div className="ds-record" key={row.id}>
          <strong>
            {row.id} · {compact(row.company)}
          </strong>
          <p className="ds-warning">{reason}</p>
          <button onClick={() => setIds(ids.filter((x) => x !== row.id))}>移出本次调度</button>
        </div>
      ))}
      {output && (
        <details>
          <summary>候选车辆与排除依据</summary>
          {output.candidates.map((r) => (
            <div key={r.id} className="ds-record">
              <b>{r.id}</b>
              <p>候选 {r.plates.join('、') || '无'}</p>
              {Object.entries(output.excluded[r.id] || {}).map(([k, v]) => (
                <p key={k}>
                  {k} · {v}
                </p>
              ))}
            </div>
          ))}
        </details>
      )}
    </WorkPanel>
  )
}

function RouteOptions({ row, c, options, routeMetric, previewRoute }) {
  const metric = routeMetric || row.routeMetric || 'km'
  const trip = options[metric]
  const save = () =>
    c.form(
      '保存路线 · ' + row.id,
      [
        {
          key: 'description',
          label: metric === 'km' ? '里程优先' : '时间优先',
          value: trip.summary,
          displayOnly: true,
          hint: trip.order.map(compact).join(' → '),
        },
      ],
      () => c.act('setRoute', 'batches', row.id, { metric }),
      '确认采用',
    )
  return (
    <details>
      <summary>
        路线选择 · {metric === 'mins' ? '时间优先' : '里程优先'}
        {metric !== row.routeMetric ? '（预演）' : ''}
      </summary>
      <div className="ds-work-actions">
        {['km', 'mins'].map((k, i) => (
          <button key={k} aria-pressed={metric === k} onClick={() => previewRoute(k)}>
            {i ? '时间优先' : '里程优先'}
          </button>
        ))}
      </div>
      <p>{trip.summary}</p>
      {!trip.route && <p>缺少点位坐标，仅展示试算结果。</p>}
      {options.samePath && <p>两种策略的路线相同</p>}
      <button className="ds-link" onClick={save}>
        保存路线策略
      </button>
    </details>
  )
}

export function BatchPanel({
  c,
  row,
  close,
  task,
  replay,
  seek,
  startPlan,
  openBatch,
  model,
  options,
  routeMetric,
  previewRoute,
}) {
  if (!row)
    return (
      <WorkPanel title="收运任务" close={close}>
        <p className="ds-empty">已更新，请重新选择任务</p>
      </WorkPanel>
    )
  const step = workflow[row.status]
  const driver = ['已派车', '在途'].includes(row.status)
  const assigned = row.status === '已派车'
  const waiting = row.status === '待派车'
  const next = driver ? driverNext(row) : ''
  const allowDriver = driver && c.can('驾驶员')
  const schedule = c.can('调度员')
  const alerts = model.issues.filter((a) => a.batch === row.id || a.source === row.id)
  const available = options?.available
  const companions = waiting && options ? model.queue.filter((r) => canCombine(row, r, options.options)) : []
  const sameTruck = driver ? model.running.filter((r) => r.id !== row.id && r.plate === row.plate) : []
  const history = ['已签收', '已处置'].includes(row.status)
  const canAdvance = step && canProcess(step, c)
  const driverStep = allowDriver && ['接单', '到达', '离开'].includes(next)
  const footer = (
    <>
      <button onClick={() => c.detail(row.id)}>记录与凭证</button>
      {driverStep && (
        <button className="ds-run" onClick={() => driverRecord(c, row, next)}>
          {next}
        </button>
      )}
      {canAdvance && (
        <button className={driverStep ? '' : 'ds-run'} onClick={() => c.next(step[0], row.id)}>
          {step[1]}
        </button>
      )}
      {!canAdvance && !driverStep && step && <small>{step[2]}办理</small>}
      {history && <button onClick={() => openReceipt(row, c)}>查看回单</button>}
    </>
  )
  return (
    <WorkPanel
      title={row.status === '已批准' ? '收运预约' : '收运任务'}
      icon="Truck"
      close={close}
      footer={footer}
    >
      <div className="ds-record chosen">
        <div>
          <strong>{row.id}</strong>
          <em className="ds-tag aqua">{row.status}</em>
        </div>
        <p>
          {compact(row.company)} · {row.zone} · {row.site}
        </p>
        <p>
          {row.waste} · {row.code} · {amount(row.amount)} 吨
        </p>
        {row.slot && (
          <p>
            {row.slot} → {compact(row.destination)}
          </p>
        )}
        {row.plate && (
          <p>
            {row.plate} · {row.driver}
            {assigned && row.events.some((x) => x.action === '改派') ? ' · 已改派' : ''}
          </p>
        )}
      </div>
      {alerts.map((a) => (
        <button className="ds-link ds-warning" key={a.id} onClick={() => c.alert(a)}>
          {a.type} · {a.status} {a.reason} →
        </button>
      ))}
      {driver && task?.vehicle?.status === '离线' && <p className="ds-warning">执行车辆定位离线</p>}
      {driver && (
        <div className="ds-record">
          <div>
            <strong>司机任务反馈</strong>
            {allowDriver && <button onClick={() => driverRecord(c, row, '异常')}>上报异常</button>}
          </div>
          <p>
            {row.driverNode ? '已记录 ' + row.driverNode : '尚无节点'} · 下一步 {next}
          </p>
          {assigned && schedule && <button onClick={() => offerAssignment(row, c, true)}>改派车辆</button>}
          {sameTruck.map((b) => (
            <button className="ds-stop" key={b.id} onClick={() => openBatch(b)}>
              同车 · {b.id} →
            </button>
          ))}
        </div>
      )}
      {waiting && options && (
        <>
          <div className="ds-record">
            <strong>
              {available ? '推荐 ' + available.v.plate + ' · ' + available.v.driver : '暂无可用车辆'}
            </strong>
            {available && (
              <p>
                可用载重 {amount(available.remain)} 吨 · 核载 {available.v.capacity} 吨
              </p>
            )}
            {available && (
              <button
                className="ds-stop"
                onClick={() =>
                  c.modal(
                    '预计配载 · ' + available.v.plate,
                    vehicleLoad(row, available.v, available.busy, '推荐车辆'),
                  )
                }
              >
                查看预计配载 →
              </button>
            )}
            {available?.busy.map((b) => (
              <button className="ds-stop" key={b.id} onClick={() => openBatch(b)}>
                可拼车 · {b.id} →
              </button>
            ))}
            {companions.map((b) => (
              <button className="ds-stop" key={b.id} onClick={() => openBatch(b)}>
                可一同调度 · {b.id} →
              </button>
            ))}
            {!companions.length && available && !available.busy.length && <p>无可拼车任务，建议单独收运。</p>}
            {companions.length > 0 && (
              <button onClick={() => startPlan([row.id, ...companions.map((b) => b.id)])}>
                同类同向同时段 · {companions.length + 1} 批试算
              </button>
            )}
            <button className="ds-stop" onClick={() => startPlan([row.id])}>
              调度沙盘 · 选择拼车任务 →
            </button>
          </div>
        </>
      )}
      {options && schedule && (
        <RouteOptions
          row={row}
          c={c}
          options={options}
          routeMetric={routeMetric}
          previewRoute={previewRoute}
        />
      )}
      {(driver || history) && (
        <div className="ds-record">
          <strong>现场计量与交接</strong>
          <p>
            交接净重{' '}
            {row.handover == null
              ? '待称重'
              : amount(row.handover) + ' 吨 · ' + (row.handoverSource || '未登记')}
          </p>
          {row.handover != null && <p>交接减申报 {(row.handover - row.amount).toFixed(3)} 吨</p>}
          {row.received != null && (
            <p>
              签收 {amount(row.received)} 吨 · {row.receiveSource || '未登记'}
            </p>
          )}
          {row.received != null && row.handover != null && (
            <p>交接减实收 {(row.handover - row.received).toFixed(3)} 吨</p>
          )}
          {row.receipt && <p>回执 {row.receipt}</p>}
        </div>
      )}
      {task && (
        <button
          className="ds-link"
          onClick={() =>
            c.modal(
              '配载 · ' + row.id,
              vehicleLoad(row, task.vehicle, sameTruck, history ? '历史批次' : '执行车辆'),
            )
          }
        >
          查看配载明细 →
        </button>
      )}
      {row.status === '已签收' && (
        <button
          className="ds-link"
          onClick={() =>
            c.modal(
              '可处置库存 · ' + row.id,
              c.kv([
                ['接收单位', row.destination],
                ['废物代码', row.code],
                ['入库（吨）', row.received],
                ['出库（吨）', row.disposed ?? 0],
                ['结存（吨）', amount(Math.max(0, row.received - (row.disposed ?? 0)))],
              ]),
            )
          }
        >
          查看可处置库存 →
        </button>
      )}
      {row.status === '已处置' && (
        <button className="ds-link" onClick={() => c.detail(row.id)}>
          查看处置记录 →
        </button>
      )}
      {task && <TripDetail key={task.id} task={task} replay={replay} seek={seek} />}
      {history && !task && <p className="ds-muted">缺少点位坐标，无法回放历史路线</p>}
    </WorkPanel>
  )
}
