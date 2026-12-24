import { useMemo, useState } from 'react'
import { amount, total } from './screenData'
import { signed } from './dispatchContext'

// Compare equal windows by declaration date. Missing handover weights contribute
// no actual tonnage. Signing and disposal remain separate indicators.
export function dispatchTrend(jobs, today, period) {
  const end = Date.parse(today)
  const days = Array.from({ length: period * 2 }, (_, i) => ({
    date: new Date(end - (period * 2 - i - 1) * 86400000).toISOString().slice(0, 10),
    rows: [],
  }))
  const index = new Map(days.map((day) => [day.date, day]))
  for (const job of jobs) {
    if (job.status !== '已批准') index.get(job.date)?.rows.push(job)
  }
  const series = days.slice(period).map(({ date, rows }) => ({
    date,
    count: rows.length,
    planned: total(rows, 'amount'),
    actual: total(rows, 'handover'),
  }))
  const tasks = days.slice(period).flatMap((d) => d.rows)
  const previous = total(
    days.slice(0, period).flatMap((d) => d.rows),
    'handover',
  )
  const actual = total(tasks, 'handover')
  const change = previous ? Math.round((100 * (actual - previous)) / previous) : null
  const rate = (match) =>
    tasks.length ? Math.round((100 * tasks.filter(match).length) / tasks.length) : null
  return {
    series,
    actual,
    change,
    planned: total(tasks, 'amount'),
    completed: rate((r) => r.status === '已处置'),
    received: rate(signed),
    closed: rate((r) => r.evidence?.closed === true),
    outstanding: tasks.filter((r) => r.status === '已处置' && r.evidence?.closed === false).length,
  }
}

const percentage = (n) => (n == null ? '—' : n + '%')
export function DispatchCharts({ jobs, model, period, setPeriod, openTasks }) {
  const [cursor, setCursor] = useState(null)
  const data = useMemo(() => dispatchTrend(jobs, model.today, period), [jobs, model.today, period])
  const high = Math.max(1, ...data.series.flatMap((d) => [d.planned, d.actual]))
  const detail = (d) =>
    d.date.slice(5) +
    ' · ' +
    d.count +
    ' 批 · 实际 ' +
    amount(d.actual) +
    ' / 计划 ' +
    amount(d.planned) +
    ' 吨'
  return (
    <section className="dw-card dw-trend">
      <h2>
        收运趋势<small>按申报日</small>
      </h2>
      <div className="dw-options">
        {[14, 7].map((days) => (
          <button
            key={days}
            aria-pressed={days === period}
            onClick={() => {
              setCursor(null)
              setPeriod(days)
            }}
          >
            近 {days} 日
          </button>
        ))}
      </div>
      <div className="dw-plot" onMouseLeave={() => setCursor(null)}>
        {data.series.map((day, i) => (
          <div key={day.date} data-active={i === cursor}>
            <i style={{ height: (100 * day.actual) / high + '%' }} />
            <i style={{ height: (100 * day.planned) / high + '%' }} />
          </div>
        ))}
        <input
          type="range"
          aria-label="按申报日查看计划与实际交接重量"
          min="0"
          max={period - 1}
          value={cursor ?? period - 1}
          aria-valuetext={detail(data.series[cursor] || data.series.at(-1))}
          onChange={(e) => setCursor(+e.target.value)}
          onFocus={(e) => setCursor(+e.target.value)}
          onBlur={() => setCursor(null)}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            setCursor(
              Math.max(0, Math.min(period - 1, Math.floor(((e.clientX - rect.x) * period) / rect.width))),
            )
          }}
        />
      </div>
      <div className="dw-caption">
        {data.series[cursor] ? (
          detail(data.series[cursor])
        ) : (
          <>
            <span>实际交接</span>
            <span>计划申报</span>
            <em>
              {data.series[0].date.slice(5)} 至 {model.today.slice(5)}
            </em>
          </>
        )}
      </div>
      <div className="dw-pairs">
        <span>
          本期收运量<b>{amount(data.actual)} 吨</b>
        </span>
        <span title="与上一等长周期比较，无基数时不计算">
          环比
          <b>
            {data.change > 0 ? '+' : ''}
            {percentage(data.change)}
          </b>
        </span>
        <span>
          计划 / 实际
          <b>
            {amount(data.planned)} / {amount(data.actual)} 吨
          </b>
        </span>
        <span title="已处置批数占本期任务比例">
          处置完成率<b>{percentage(data.completed)}</b>
        </span>
      </div>
      <div className="dw-line dw-evidence">
        <span>签收率 <b>{percentage(data.received)}</b></span>
        <button title="已处置且证据齐备、无未结工单的批数占本期任务比例"
          onClick={() => openTasks({stage: '证据已闭环', time: '近' + period + '日申报'})}>
          证据闭环率 <b>{percentage(data.closed)}</b>
        </button>
        <button title="查看已处置但证据或工单未闭环的任务"
          onClick={() => openTasks({stage: '处置未闭环', time: '近' + period + '日申报'})}>
          未闭环 {data.outstanding} →
        </button>
      </div>
      <div className="dw-bar">
        <i style={{ width: (data.closed || 0) + '%' }} />
      </div>
    </section>
  )
}
