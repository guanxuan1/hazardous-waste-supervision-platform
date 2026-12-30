import { useEffect, useRef, useState } from 'react'
import { csv } from '../../../components/operations/download'
import { batchPlan } from '../../logistics/domain/batchPlan'
import { confirmPlan } from '../../logistics/actions/confirmPlan'
import { bestPlan, useDispatchPlan, usePoolCandidates } from '../../logistics/domain/useDispatchPlan'
import { DispatchKpis } from './DispatchKpis'
import { InlineOperation } from './ScreenOperations'
import { PlanningPool } from './PlanningPool'
import { PlanningMap } from './PlanningMap'
import { PlanningDecision, defaultWeights } from './PlanningDecision'
import { amount, total } from './screenData'
import { taskDeadline } from './taskTiming'
import './planning-center.css'

function planKpis(model, selected, plan, metric, fleet, data, openTasks) {
  const count = new Set(data?.candidates.flatMap((c) => c.plates))
  const online = fleet.filter((v) => v.status === '在线').length
  const trips = model.trucks.filter((r) => r.plan)
  const mins = trips.length
    ? Math.round(
        total(
          trips.map((r) => r.plan),
          'mins',
        ) / trips.length,
      )
    : '—'
  const pct = fleet.length ? Math.round((model.trucks.length * 100) / fleet.length) : '—'
  return [
    {
      icon: 'Truck',
      label: '可用车辆',
      value: data ? count.size : '—',
      unit: '辆',
      note: online + ' 在线 · 单批可匹配',
    },
    {
      icon: 'ClipboardList',
      label: '待调度任务',
      value: model.queue.length,
      unit: '批',
      color: 'gold',
      note: '已选 ' + selected.length + ' 批 · ' + amount(total(selected, 'amount')) + ' 吨',
      onClick: () => openTasks({ stage: '待派车' }),
    },
    {
      icon: 'Gauge',
      label: '车辆利用率',
      value: pct,
      unit: '%',
      note: model.trucks.length + ' 执行中 / ' + fleet.length + ' 辆',
    },
    {
      icon: 'Navigation',
      label: '平均运输时长',
      value: mins,
      unit: '分钟',
      color: 'cyan',
      note: '执行车辆 · 模拟行驶',
    },
    {
      icon: 'Route',
      label: '本次方案里程',
      value: plan?.feasible ? amount(plan.km) : '—',
      unit: 'km',
      color: 'blue',
      note: '模拟路网 · 含至处置点行程',
    },
    {
      icon: 'ShieldCheck',
      label: '方案可行性',
      value: plan ? 'ABC'[metric] : '—',
      unit: plan ? (plan.feasible ? '可行' : '不可行') : '',
      color: plan && !plan.feasible ? 'red' : 'aqua',
      note: !plan ? '待校验' : plan.feasible ? '硬性通过 · 限行待复核' : '硬性约束未通过',
    },
  ]
}

function exportPreview(selected, plan, version) {
  csv('调度预演-v' + version, [
    ['批次编号', '产废企业', '申报量（吨）', '建议车辆', '预计到达', '预约时段', '接收单位'],
    ...selected.map((row) => {
      const group = plan.groups.find((g) => g.added.includes(row.id))
      return [
        row.id,
        row.company,
        row.amount,
        group?.plate || '未分配',
        group?.eta[group.order.indexOf(row.id)],
        row.slot,
        row.destination,
      ]
    }),
  ])
}

function PlanResult({
  plan,
  output,
  selected,
  metric,
  choose,
  best,
  message,
  save,
  retry,
  confirm,
  disabled,
}) {
  const pending = plan?.checks.filter((c) => c.status !== '通过').length
  return (
    <>
      <div className="pc-quick" aria-label="方案快选">
        {['A', 'B', 'C'].map((name, i) => {
          const p = output?.plans[i]
          return (
            <button key={name} className="pc-plan" aria-pressed={metric === i} onClick={() => choose(i)}>
              <span>
                方案 {name}
                {best && best === p && ' · 推荐'}
              </span>
              <strong>{p ? (p.feasible ? p.groups.length + ' 车' : '不可行') : '—'}</strong>
              <small>
                {p?.feasible ? amount(p.km) + ' km · ' + p.finish + ' 完成' : p ? '硬性约束未通过' : '待计算'}
              </small>
            </button>
          )
        })}
      </div>
      <section className="pc-result" aria-label="调度结果">
        <div className="pc-summary">
          <span>
            已选任务 <b>{selected.length}</b>
          </span>
          <span>
            已匹配车辆 <b>{plan?.groups.length ?? '—'}</b>
          </span>
          <span>
            待解决约束 <b>{pending ?? '—'}</b>
          </span>
          <span>
            预计总里程 <b>{plan?.feasible ? amount(plan.km) + ' km' : '—'}</b>
          </span>
          <span>
            预计完成 <b>{plan?.finish || '—'}</b>
          </span>
        </div>
        <div className="pc-actions">
          <button className="pc-btn" disabled={!plan} onClick={save}>
            保存方案
          </button>
          <button className="pc-btn" onClick={retry} disabled={!selected.length}>
            重新计算
          </button>
          <button className="pc-btn pc-primary pc-confirm" disabled={disabled} onClick={confirm}>
            确认调度
          </button>
        </div>
        {message && (
          <p className="pc-status" role="status">
            {message}
          </p>
        )}
      </section>
    </>
  )
}

function readDraft(key) {
  try {
    const d = JSON.parse(sessionStorage.getItem(key))
    if (
      d &&
      Array.isArray(d.ids) &&
      d.ids.every((id) => typeof id === 'string') &&
      d.ids.length > 0 &&
      d.ids.length <= 40 &&
      new Set(d.ids).size === d.ids.length &&
      Array.isArray(d.history) &&
      d.history.every(
        (r) =>
          Number.isInteger(r?.no) &&
          typeof r.name === 'string' &&
          typeof r.time === 'string' &&
          [0, 1, 2].includes(r.metric),
      ) &&
      [0, 1, 2].includes(d.metric) &&
      typeof d.ordered === 'boolean' &&
      typeof d.plate === 'string' &&
      typeof d.weights === 'string'
    )
      return d
  } catch {
    /* Session storage can be disabled. */
  }
  return null
}

function Planner({ snapshot, current, model, scene, actions, openTasks }) {
  const { c } = actions
  const { version, today } = snapshot
  const draftKey = ['dispatch-plan', current.id || 'guest', current.role, model.zone].join(':')
  const [saved, setSaved] = useState(() => readDraft(draftKey))
  // A direct batch link always takes precedence over returning to an in-memory preview.
  const [resume] = useState(() => {
    const previous = scene.state.planner
    if (previous?.key !== draftKey || previous.version !== version) return null
    if (scene.state.ids && scene.state.ids.join(',') !== previous.ids.join(',')) return null
    return previous
  })
  const [ordered, setOrdered] = useState(resume?.ordered ?? false)
  const [plate, setPlate] = useState(resume?.plate ?? '')
  const [weights, setWeights] = useState(resume?.weights ?? defaultWeights)
  const [manual, setManual] = useState(resume?.manual ?? null)
  const [focusId, focus] = useState('')
  const [history, setHistory] = useState(resume?.history ?? [])
  const event = useRef(resume ? '返回预演' : '系统计算')
  const queue = model.queue
    .map((row) => {
      const estimate = snapshot.forecast.rows.find((s) =>
        s.company === row.company && s.site === row.site && s.code === row.code)
      return { ...row, deadline: taskDeadline(row, today), fullDate: estimate?.levelTrend?.fullDate }
    })
    .sort((a, b) => a.deadline.rank - b.deadline.rank ||
      (a.fullDate || '9999').localeCompare(b.fullDate || '9999') ||
      (a.slot || '').localeCompare(b.slot || ''))
  const byId = new Map(queue.map((r) => [r.id, r]))
  const queueIds = queue.map((r) => r.id)
  const all = queueIds.slice(0, 40)
  const [initial] = useState(resume?.ids ?? all)
  const ids = scene.state.ids ?? initial
  const selected = ids.map((id) => byId.get(id)).filter(Boolean)
  const canConfirm = c.can('调度员') || (selected.length > 0 && selected.every(row => row.canDispatch))
  const changed = selected.length !== ids.length
  const active = ids.includes(focusId) ? focusId : selected[0]?.id
  const options = { plate, ordered, weights }
  // Reuse the default preview as a candidate matrix even when the selected list is empty.
  const pool = useDispatchPlan(all, version)
  const defaults = !plate && !ordered && weights === defaultWeights && ids.join(',') === all.join(',')
  const custom = useDispatchPlan(defaults || changed ? [] : ids, version, options)
  const result = defaults ? pool : custom
  const { output, error, loading } = result
  const matrix = usePoolCandidates(queueIds, version, pool.output)
  const data = matrix.data || output
  const best = bestPlan(output)
  const metric = manual ?? (best ? output.plans.indexOf(best) : 0)
  const plan = output?.plans[metric]
  const groups = plan?.groups || []
  const fleet = snapshot.data.vehicles.filter(
    (v) => model.fleet.includes(v) || data?.candidates.some((r) => r.plates.includes(v.plate)),
  )
  const blocked = !plan?.feasible || plan.checks.some((check) => check.hard && check.status !== '通过')
  const canRestore = !!saved && saved.version === version && saved.ids.every((id) => byId.has(id))
  const message = changed
    ? '部分任务已不在待派车队列，请重新选择。'
    : !selected.length
      ? '请勾选待派任务'
      : error ||
        (loading
          ? '正在计算三套方案…'
          : blocked
            ? '无法派车 · ' + (plan?.reasons.join('、') || '请检查约束')
            : !canConfirm
              ? '只读预演 · 调度员可确认派车'
              : groups.some((g) => g.order.length > g.added.length)
                ? '合并后将更新同车站序，请核对执行顺序。'
                : '')
  useEffect(() => {
    scene.field('planner')({ key: draftKey, version, ids, ordered, plate, weights, manual, history })
  }, [draftKey, version, ids, ordered, plate, weights, manual, history])
  useEffect(() => {
    if (!output) return
    const item = {
      name: event.current || '系统计算',
      metric,
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
    }
    event.current = ''
    setHistory((entries) => [{ ...item, no: (entries[0]?.no || 0) + 1 }, ...entries].slice(0, 30))
  }, [output, metric])

  function adjust(name) {
    event.current = name
    scene.update({ highlight: '', metric: 0 })
    setManual(null)
  }
  function choose(i, highlight = '') {
    if (metric !== i) event.current = '切换方案'
    setManual(i)
    scene.update({ metric: i, highlight })
  }
  function changeIds(next, sort = false, id = '') {
    if (next.length > 40) return c.toast('每次最多调度 40 批，请按预约时段筛选。')
    adjust(sort !== ordered || (sort && next.length === ids.length) ? '调整顺序' : '调整任务')
    setOrdered(sort)
    focus(id)
    scene.field('ids')(next)
  }
  function choosePlate(value) {
    adjust('调整车辆')
    setPlate(value)
  }
  function apply(value) {
    adjust('调整权重')
    setWeights(value)
    if (value === weights) result.retry()
  }
  function retry() {
    event.current = '重新计算'
    if (!defaults && (pool.error || matrix.error)) pool.retry()
    result.retry()
  }
  function save() {
    const draft = { ids, metric, version, history, ...options }
    setSaved(draft)
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(draft))
      c.toast('预演已保存在本标签页，未派车。可从方案版本记录恢复。')
    } catch {
      c.toast('浏览器存储不可用，预演仅保留至离开本页。')
    }
  }
  function restore() {
    if (!canRestore) return
    event.current = '恢复预演'
    setHistory(saved.history)
    setManual(saved.metric)
    setPlate(saved.plate)
    setOrdered(saved.ordered)
    setWeights(saved.weights)
    scene.update({ ids: saved.ids, metric: saved.metric, highlight: '' })
    c.toast('已恢复本标签页的预演，尚未派车。')
  }
  function confirm() {
    if (blocked || actions.pending || output.version !== c.version || !canConfirm) return
    const normalized = batchPlan(c, selected, output).plans[metric]
    confirmPlan(c, normalized, {
      changes: [
        plan !== best && '切换到方案 ' + 'ABC'[metric],
        plate && '指定车辆 ' + plate,
        ordered && '指定顺序',
        weights !== defaultWeights && '修改评分权重',
      ].filter(Boolean),
      apply: (note) =>
        c.act('adoptPlan', 'batches', '', {
          ids,
          metric: plan.metric,
          ...options,
          previewModel: output.model,
          note,
        }),
    })
  }
  return (
    <>
      <DispatchKpis items={planKpis(model, selected, plan, metric, fleet, data, openTasks)} />
      <div className="pc-layout">
        <PlanningPool
          {...{
            model,
            queue,
            selected,
            active,
            focus,
            data,
            groups,
            plate,
            choosePlate,
            changeIds,
            ordered,
            fleet,
            openTasks,
          }}
          error={pool.error || matrix.error}
        />
        <section className="pc-middle" aria-label="调度方案">
          <PlanningMap {...{ model, scene, output, selected, active, focus, metric, choose, groups }} />
          <PlanResult
            {...{ plan, output, selected, metric, choose, best, message, save, retry, confirm }}
            disabled={blocked || actions.pending || !canConfirm}
          />
          <div className="pc-row">
            <small>路线及限行数据为模拟，正式派车前请核对。</small>
            <button disabled={!plan} onClick={() => exportPreview(selected, plan, version)}>
              导出预演 ↗
            </button>
          </div>
        </section>
        {actions.view ? (
          <InlineOperation actions={actions} />
        ) : (
          <PlanningDecision
            {...{
              output,
              plan,
              metric,
              choose,
              best,
              weights,
              apply,
              message,
              history,
              saved,
              restore,
              canRestore,
            }}
            actor={current.name || current.role || '访客'}
          />
        )}
      </div>
    </>
  )
}

export function PlanningCenter(props) {
  return <Planner key={props.model.zone} {...props} />
}
