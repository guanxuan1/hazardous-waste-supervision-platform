import { useId, useMemo, useState } from 'react'
import { amount, total } from './screenData'
import { allSigned, scales, signed } from './dispatchContext'

// Use the business date and the same five stages as the board. A task is counted
// on its declaration date, even if it is signed for on a later day.
function dailySeries(tasks, today) {
  const counts = new Map()
  const start = Date.parse(today + 'T00:00:00Z')
  const days = Array.from({ length: 14 }, (_, i) => ({
    date: new Date(start - (13 - i) * 86400000).toISOString().slice(0, 10),
    rows: [],
  }))
  const index = new Map(days.map((day) => [day.date, day]))
  for (const task of tasks) {
    const day = index.get(task.date)
    if (!day) continue
    day.rows.push(task)
    counts.set(task.waste, (counts.get(task.waste) || 0) + 1)
  }
  const primary = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
  return {
    primary,
    days: days.map(({ date, rows }) => ({
      date,
      count: rows.length,
      values: [
        total(
          rows.filter((r) => r.waste === primary),
          'amount',
        ),
        total(
          rows.filter((r) => r.waste !== primary),
          'amount',
        ),
      ],
    })),
  }
}

function Plot({ series, labels, bars = false }) {
  const id = useId()
  const [cursor, point] = useState(null)
  const high = Math.max(...series.flatMap((d) => d.values), 1)
  const step = high > 12 ? 5 : high > 5 ? 2 : 1
  const ceiling = Math.ceil(high / step) * step
  const x = (i) => (bars ? ((i + 0.5) * 280) / series.length : 4 + (i * 272) / (series.length - 1))
  const y = (value) => 79 - (73 * value) / ceiling
  const current = series[cursor]
  const unit = bars ? '批' : '吨'
  const summary = (d) =>
    d.date.slice(5) + ' ' + labels.map((name, i) => name + ' ' + amount(d.values[i]) + unit).join('，')
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    point(
      Math.min(series.length - 1, Math.max(0, Math.floor(((e.clientX - box.x) / box.width) * series.length))),
    )
  }
  return (
    <div className="dc-plot">
      <div className="dc-caption">
        <b>{bars ? '任务量 · 批' : '申报量 · 吨'}</b>
        {labels.map((name, i) => (
          <span key={i} className={'dc-series-' + i}>
            {name}
          </span>
        ))}
      </div>
      <div className="dc-plot-body">
        <span>{ceiling}</span>
        <span>0</span>
        <svg viewBox="0 0 280 84" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            {labels.map((_, i) => (
              <linearGradient key={i} id={id + i} x1="0" y1="0" x2="0" y2="1" className={'dc-series-' + i}>
                <stop stopColor="currentColor" stopOpacity={bars ? 1 : 0.38} />
                <stop offset="100%" stopColor="currentColor" stopOpacity={bars ? 0.48 : 0.01} />
              </linearGradient>
            ))}
          </defs>
          {[6, 30, 55, 79].map((v) => (
            <path key={v} d={'M0 ' + v + 'H280'} stroke="#93b3c632" strokeDasharray={v === 79 ? '' : '3 4'} />
          ))}
          {labels.map((_, k) => {
            if (bars)
              return series.map((d, i) => (
                <rect
                  key={k + '-' + i}
                  x={x(i) + (k ? 1.3 : -9)}
                  width="7.7"
                  y={y(d.values[k])}
                  height={79 - y(d.values[k])}
                  rx="1"
                  fill={'url(#' + id + k + ')'}
                />
              ))
            const line = series.map((d, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(d.values[k])).join(' ')
            return (
              <g key={k} className={'dc-series-' + k}>
                <path d={line + ' V79 H4 Z'} fill={'url(#' + id + k + ')'} />
                <path
                  d={line}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                {series.map((d, i) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(d.values[k])}
                    r={cursor === i || i === series.length - 1 ? 3 : 1.4}
                    fill="currentColor"
                  />
                ))}
              </g>
            )
          })}
          {current && <path d={'M' + x(cursor) + ' 0v82'} stroke="#d5f6ff" strokeDasharray="3 3" />}
        </svg>
        <input
          type="range"
          min="0"
          max={series.length - 1}
          step="1"
          value={cursor ?? series.length - 1}
          aria-label={bars ? '按申报日查看近七日任务和前七日同期任务' : '按申报日查看近十四日任务量'}
          aria-valuetext={summary(current || series.at(-1))}
          onChange={(e) => point(+e.target.value)}
          onFocus={(e) => point(+e.target.value)}
          onBlur={() => point(null)}
          onPointerMove={move}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') point(null)
          }}
        />
        {current && <div className="dc-readout">{summary(current)}</div>}
      </div>
      <div className="dc-dates">
        {series
          .filter((_, i) => bars || [0, 3, 6, 9, 13].includes(i))
          .map((d) => (
            <span key={d.date}>{bars ? d.date.slice(8) : d.date.slice(5)}</span>
          ))}
      </div>
    </div>
  )
}

function Ratio({ label, count, base, onClick }) {
  const display = base ? Math.round((count * 100) / base) + '%' : '—'
  return (
    <button type="button" className="dc-ratio" onClick={onClick} title={label + ' ' + count + ' / ' + base}>
      <span style={{ '--share': base ? count / base : 0 }}>
        <b>{display}</b>
      </span>
      <span>
        {label}
        <small>
          {count} / {base}
        </small>
      </span>
    </button>
  )
}

export function DispatchCharts({ jobs, model, showFleet, changeView, changeMode }) {
  const tasks = useMemo(() => jobs.filter((r) => r.status !== '已批准'), [jobs])
  const { primary, days } = useMemo(() => dailySeries(tasks, model.today), [tasks, model.today])
  const weeks = days.slice(7).map((d, i) => ({ date: d.date, values: [d.count, days[i].count] }))
  return (
    <div className="dc-analysis">
      {primary ? (
        <>
          <Plot series={days} labels={[primary, '其他']} />
          <Plot bars series={weeks} labels={['近7日', '前7日']} />
        </>
      ) : (
        <p className="ds-empty">近 14 日没有收运任务</p>
      )}
      <div className="dc-ratios">
        <Ratio
          label="车辆在线"
          count={model.fleet.filter((r) => r.status === '在线').length}
          base={model.fleet.length}
          onClick={() => {
            changeMode('overview')
            showFleet('车队')
          }}
        />
        <Ratio
          label="任务签收"
          count={tasks.filter(signed).length}
          base={tasks.length}
          onClick={() => changeView(scales, allSigned)}
        />
      </div>
    </div>
  )
}
