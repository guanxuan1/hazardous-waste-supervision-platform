import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import type { View } from '../../supervision/operations'
import { useWorkspace } from '../../supervision/stores/workspace'
import { needsAttention, palette, trialReport, type Metric } from '../trial'
import { DailyChart, FlowOrbit, Gauge, tint } from './TrialCharts'
import { TrialDetails } from './TrialDetails'
import '../styles/trial.css'

const symbols = ['Building2', 'Scale', 'Link', 'FileCheck2']
const units = ['家', '单', '单', '单']
const queue = ['待完善档案', '计量待补证', '联单待确认', '凭证逾期', '未办结工单']
const value = (metric: Metric) => (metric.rows.length ? metric.value : '—')
const arrow = <Icon name="ArrowUpRight" size={16} />

function Dispatch({ metric: m, open }: { metric: Metric; open: () => void }) {
  const n = m.rows.length + m.excluded.length
  const timed = m.rows.map((r) => parseFloat(r.result))
  const distribution = timed.length
    ? ([
        ['15 分以内', timed.filter((t) => t <= 15).length],
        ['15 – 30 分', timed.filter((t) => t > 15 && t <= 30).length],
        ['30 – 60 分', timed.filter((t) => t > 30 && t <= 60).length],
        ['超过 60 分', timed.filter((t) => t > 60).length],
      ] as const)
    : ['计时时间待核', '待派车 / 受理', '待准入核查', '未进入派车'].map(
        (label) => [label, m.excluded.filter((r) => r.result === label).length] as const,
      )
  return (
    <button className="tr-box tr-dispatch" onClick={open}>
      <span className="tr-line">
        <b>调度时效</b>
        {arrow}
      </span>
      <span className="tr-score">
        <strong>{value(m)}</strong>中位数　{m.delta}
      </span>
      <small>{timed.length ? m.base : '暂无完整计时记录'}</small>
      <span className="tr-line tr-split">
        {timed.length ? '派车耗时分布' : '计时数据核对'}
        <small>未计入 {m.excluded.length} 单</small>
      </span>
      {distribution.map(([label, count], i) => (
        <span className="tr-dist" key={label} style={tint(palette[[1, 0, 2, 3][i]])}>
          {label}
          <i>
            <span style={{ width: (100 * count) / (timed.length || n || 1) + '%' }} />
          </i>
          <b>{count}</b>
        </span>
      ))}
    </button>
  )
}

export function TrialBoard({ context: c }: View) {
  const scope = useWorkspace((s) => s.scope)
  const [filter, setFilter] = useState('')
  const companies = c.data.companies.filter((r) => !scope.zone || r.zone === scope.zone)
  const company = companies.some((r) => r.name === filter) ? filter : ''
  const report = useMemo(
    () => trialReport(c.data, scope, company, c.asOf ?? ''),
    [c.data, scope, company, c.asOf],
  )
  const [detail, open] = useState<{ metric: Metric; initial?: 'focus' | 'all' }>()
  useEffect(() => {
    open(undefined)
  }, [c.version])
  useEffect(() => {
    if (!company) setFilter('')
  }, [company])
  const show = (metric: Metric) => open({ metric })
  const { items, cards } = report
  const [, , , proof, review, dispatch, rule] = cards
  const checked = new Set(rule.rows.map((r) => r.id))
  const hit = new Set(rule.rows.filter((r) => r.ok).map((r) => r.id))
  const registered = review.rows.length
  const reviewing = review.rows.filter((r) => r.result === '复核中').length
  const reviewStates = [
    ['待处理', registered - review.count - reviewing],
    ['复核中', reviewing],
    ['已办结', review.count],
  ] as const
  const cells = Math.min(items.length, 120)
  return (
    <div className="trial-board">
      <div className="tr-info">
        <label>
          <Icon name="Building2" size={15} />
          <select aria-label="筛选企业" value={company} onChange={(e) => setFilter(e.target.value)}>
            <option value="">全部企业</option>
            {companies.map((r) => (
              <option key={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <span>
          {report.daily[0].date} 至 {scope.date} · 按登记日统计，档案取当前在册
        </span>
        <small>本机演示　·　验收目标待确认</small>
      </div>
      <div className="tr-kpis">
        {cards.slice(0, 4).map((m, i) => (
          <button className="tr-box" key={m.key} style={tint(palette[i])} onClick={() => show(m)}>
            <Gauge metric={m} icon={symbols[i]} />
            <span>
              <span className="tr-line">
                <b>{m.name}</b>
                {arrow}
              </span>
              <strong>{value(m)}</strong>
              <small>
                {m.rows.length
                  ? m.base + ' ' + units[i]
                  : m === proof && m.excluded.length
                    ? m.excluded.length + ' 单未计入'
                    : '暂无样本'}{' '}
                <span>{m.delta}</span>
              </small>
            </span>
          </button>
        ))}
      </div>
      <div className="tr-core">
        <div className="tr-left">
          <button className="tr-box" onClick={() => show(review)}>
            <span className="tr-line">
              <b>{review.name}</b>
              {arrow}
            </span>
            <span className="tr-score">
              <strong>{value(review)}</strong>
              {review.base} 件　{review.delta}
            </span>
            <span className="tr-segments">
              {reviewStates.map(([name, n], i) => (
                <i
                  key={name}
                  style={{ width: (100 * n) / (registered || 1) + '%', background: palette[[3, 1, 0][i]] }}
                />
              ))}
            </span>
            <span className="tr-line">
              {reviewStates.map(([name, n], i) => (
                <small key={name} style={tint(palette[[3, 1, 0][i]])}>
                  <i />
                  {name} {n}
                </small>
              ))}
            </span>
          </button>
          <button className="tr-box" onClick={() => show(rule)}>
            <span className="tr-line">
              <b>{rule.name}</b>
              {arrow}
            </span>
            <span className="tr-score">
              <strong>{value(rule)}</strong>
              {rule.rows.length ? rule.base + ' 组　' + rule.delta : '暂无有效校验记录'}
            </span>
            <span className="tr-matrix" aria-hidden="true">
              {Array.from({ length: cells }, (_, i) => {
                const position = ((i + 0.5) * items.length) / cells
                return (
                  <i
                    key={i}
                    data-state={position < hit.size ? 'hit' : position < checked.size ? 'clear' : 'unknown'}
                  />
                )
              })}
            </span>
            <small>
              {checked.size > 0 && '命中 ' + hit.size + ' 单　'}已校验 {checked.size} 单　未计入{' '}
              {rule.excluded.length} 单
            </small>
          </button>
        </div>
        <FlowOrbit report={report} show={show} />
        <Dispatch metric={dispatch} open={() => show(dispatch)} />
      </div>
      <div className="tr-bottom">
        <DailyChart report={report} show={show} />
        <section className="tr-box tr-queue">
          <div className="tr-line">
            <h2>待核对事项</h2>
            <small>按指标查看明细</small>
          </div>
          <div>
            {queue.map((name, i) => {
              const m = cards[i]
              const n = m.rows.filter((r) => needsAttention(m, r)).length
              return (
                <button key={name} onClick={() => open({ metric: m, initial: n ? 'focus' : undefined })}>
                  <Icon name={symbols[i] || 'ShieldAlert'} size={18} />
                  <strong>{m.rows.length ? n : '—'}</strong>
                  {name}
                </button>
              )
            })}
          </div>
        </section>
      </div>
      {detail && <TrialDetails {...detail} report={report} context={c} close={() => open(undefined)} />}
    </div>
  )
}
