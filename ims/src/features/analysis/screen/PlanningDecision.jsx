import { useState } from 'react'
import { amount } from './screenData'

export const weightNames = ['距离', '时间窗口', '利用率', '成本', '路线风险']
export const defaultWeights = '25,25,20,15,15'
const strategies = ['里程优先', '时间优先', '综合均衡']
const decimal = (n) => (n == null ? '—' : Number(n.toFixed(1)))

function Weights({ weights, apply }) {
  const [values, setValues] = useState(weights.split(','))
  const sum = values.reduce((n, v) => n + Number(v), 0)
  const valid = sum === 100 && values.every((v) => /^\d{1,3}$/.test(v))
  return (
    <details>
      <summary>评分权重 · 调整</summary>
      <div className="pc-weights">
        {weightNames.map((name, i) => (
          <label key={name}>
            {name}
            <input
              type="number"
              required
              min="0"
              max="100"
              value={values[i]}
              onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
            />
          </label>
        ))}
      </div>
      <div className="pc-row">
        <small className={valid ? 'pc-muted' : 'pc-caution'}>合计 {sum}% · 须为 100%</small>
        <button className="pc-btn" onClick={() => setValues(defaultWeights.split(','))}>
          重置
        </button>
        <button className="pc-btn" disabled={!valid} onClick={() => apply(values.map(Number).join(','))}>
          应用并重算
        </button>
      </div>
      <p className="pc-muted">车辆资质、核载与类别等硬性约束独立校验。成本与风险为模拟指数。</p>
    </details>
  )
}

function Comparison({ output, metric, choose, weights, apply }) {
  const [expanded, setExpanded] = useState(false)
  const fields = [
    ['里程 / 车辆', (p) => (p.feasible ? decimal(p.km) + ' km · ' + p.groups.length + ' 辆' : '—')],
    ['综合评分', (p) => decimal(p.score)],
    ['硬性约束', (p) => (!p ? '—' : p.feasible ? '通过' : <strong className="pc-error">不通过</strong>)],
  ]
  if (expanded)
    fields.push(
      ['预计完成', (p) => p.finish || '—'],
      ['合计用时', (p) => (p.feasible ? p.mins + ' 分钟' : '—')],
      ['现场作业', (p) => (p.feasible ? p.service + ' 分钟' : '—')],
      ['模拟行驶', (p) => (p.feasible ? p.drivingMinutes + ' 分钟' : '—')],
      ['运力利用率', (p) => (p.feasible ? decimal(p.utilizationPct) + '%' : '—')],
      ...weightNames.map((name, i) => [name + '得分', (p) => decimal(p.scores[i])]),
    )
  return (
    <section>
      <div className="pc-row">
        <h3>02 方案对比</h3>
        <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起详细数据' : '展开详细数据 ›'}
        </button>
      </div>
      <table className="pc-compare">
        <thead>
          <tr>
            <th>对比指标</th>
            {['A', 'B', 'C'].map((name, i) => (
              <th key={name} data-active={metric === i}>
                <button onClick={() => choose(i)}>方案 {name}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {fields.map(([label, render]) => (
            <tr key={label}>
              <th>{label}</th>
              {[0, 1, 2].map((i) => (
                <td key={i} data-active={metric === i}>
                  {output ? render(output.plans[i]) : '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pc-muted">
        {weights
          .split(',')
          .map((v, i) => weightNames[i] + ' ' + v + '%')
          .join(' · ')}
      </p>
      <Weights key={weights} weights={weights} apply={apply} />
    </section>
  )
}

function ServiceBasis({ plan, candidates }) {
  const estimates = plan.feasible
    ? plan.groups.flatMap((g) => g.serviceBreakdown)
    : candidates.map((c) => c.serviceEstimate).filter(Boolean)
  if (!estimates.length) return null
  const demo = estimates.filter((s) => s.source === 'demo').length
  return (
    <details className="pc-service">
      <summary>
        作业时长依据 · {plan.feasible ? plan.service : estimates.reduce((n, e) => n + e.minutes, 0)} 分钟
        {demo > 0 && ' · ' + demo + ' 批演示保底'}
      </summary>
      <p className="pc-muted">
        仅统计同代码、同申报量区间，且已签收或已处置的完整到达、交接、离开记录。每批至少预留 10 分钟。
      </p>
      {plan.feasible && (
        <p>
          各车合计 {plan.mins} 分钟，含模拟行驶 {plan.drivingMinutes} 分钟和已有配载作业。
        </p>
      )}
      {estimates.map((s) => (
        <div key={s.id}>
          <strong>
            {s.id} · {s.minutes} 分钟
          </strong>
          <p>
            {s.scene} · {s.samples} 批有效样本
          </p>
          <p className={s.source === 'demo' ? 'pc-caution' : 'pc-muted'}>{s.basis}</p>
        </div>
      ))}
    </details>
  )
}

function Reasons({ plan, reason, choose, metric }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <section>
      <div className="pc-row">
        <h3>03 推荐理由</h3>
        {plan && (
          <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? '收起依据' : '展开依据 ›'}
          </button>
        )}
      </div>
      <p className={plan?.feasible ? 'pc-muted' : 'pc-caution'}>{reason}</p>
      {plan?.limited && <p className="pc-caution">搜索达到上限，仅显示已计算的方案。</p>}
      {expanded && plan && (
        <div className="pc-reasons">
          {plan.reasons.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
          {plan.groups.map((g) => (
            <button className="pc-item" key={g.plate} onClick={() => choose(metric, g.plate)}>
              <strong>
                {g.plate} · {amount(g.km)} km · {g.mins} 分钟
              </strong>
              <span>
                载重 {g.loadT} / {g.capacityT} 吨 · 工时 {g.driverMinutes} 分钟
              </span>
              <span>{g.order.map((id, i) => id + ' ' + g.eta[i]).join(' → ')}</span>
              <span>预计 {g.finish} 到达接收单位</span>
              {g.added.length < g.order.length && <span className="pc-caution">合并后将更新同车站序</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function PlanningDecision({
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
  actor,
}) {
  const reason = !plan
    ? message
    : !plan.feasible
      ? plan.reasons.join(' · ')
      : plan === best
        ? plan.reasons[0] + '，综合评分最高。'
        : '优先推荐方案 ' + 'ABC'[output.plans.indexOf(best)] + '，综合评分 ' + decimal(best?.score) + '。'
  return (
    <aside className="pc-panel pc-decision pc-scroll" aria-label="智能调度决策" data-scene-scroll="">
      <div className="pc-head">
        <h2>智能调度决策</h2>
        <small>
          {best ? '推荐方案 ' + 'ABC'[output.plans.indexOf(best)] : plan ? '暂无可执行方案' : '预演'}
        </small>
      </div>
      <div className="pc-toggle">
        {['A', 'B', 'C'].map((name, i) => (
          <button key={name} aria-pressed={metric === i} onClick={() => choose(i)}>
            方案 {name}
          </button>
        ))}
      </div>
      <section>
        <div className="pc-row">
          <h3>01 方案核心指标</h3>
          <small>{strategies[metric]}</small>
        </div>
        <div className="pc-core">
          {[
            ['预计里程', decimal(plan?.km) + ' km'],
            ['预计完成', plan?.finish],
            ['使用车辆', plan?.groups.length + ' 辆'],
            ['运力利用率', decimal(plan?.utilizationPct) + '%'],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{plan?.feasible ? value : '—'}</strong>
            </div>
          ))}
        </div>
        {plan && <ServiceBasis plan={plan} candidates={output.candidates} />}
      </section>
      <Comparison {...{ output, metric, choose, weights, apply }} />
      <Reasons {...{ plan, reason, choose, metric }} />
      <section>
        <div className="pc-row">
          <h3>04 约束校验</h3>
          <small>{plan?.feasible ? '硬性全部通过' : plan ? '派车已阻止' : '待校验'}</small>
        </div>
        {plan?.checks.map((check) => (
          <details key={check.key} className="pc-check" data-status={check.status}>
            <summary>
              <span>
                {check.label}（{check.hard ? '硬性' : '软性'}）
              </span>
              <b>
                {check.status}
                {!check.hard && ' · 模拟'}
              </b>
            </summary>
            <p className="pc-muted">{check.detail}</p>
          </details>
        ))}
        {!plan && <p className="pc-muted">{message}</p>}
      </section>
      <details className="pc-history">
        <summary>
          方案版本记录 · {history.length} 次{saved && ' · 已保存预演'}
        </summary>
        {saved && (
          <button className="pc-btn" disabled={!canRestore} onClick={restore}>
            {canRestore ? '恢复预演' : '预演已过期'} · 方案 {'ABC'[saved.metric]} · {saved.ids.length} 批 · v
            {saved.version}
          </button>
        )}
        {history.map((item) => (
          <div className="pc-row" key={item.no}>
            <span>
              V{item.no} · {item.name} · 方案 {'ABC'[item.metric]}
            </span>
            <small>
              {item.name === '系统计算' ? '系统' : actor} · {item.time}
            </small>
          </div>
        ))}
      </details>
      <p className="pc-muted">保存仅在当前标签页保留预演。确认调度后由服务端复核快照和所有硬性约束。</p>
    </aside>
  )
}
