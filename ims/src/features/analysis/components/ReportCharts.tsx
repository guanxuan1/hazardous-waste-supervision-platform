import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Icon } from '../../../components/icons/Icon'
import { csv, fmt } from '../../../components/operations/ui.js'
import { reading, type ReportItem } from '../metrics'
import type { ReportResult } from '../hooks/useReport'
import { Composition } from './Composition'

// Defer the charts in the rest of the scrolling workspace until they approach the viewport.
function ChartFrame({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (ready || !host.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setReady(true)
      },
      { rootMargin: '640px 0px' },
    )
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [ready])
  return (
    <div ref={host} className="report-plot">
      {ready && children}
    </div>
  )
}

function range(days: ReportItem[]) {
  const first = days[0].name.slice(5)
  return days.length === 1 ? first : first + ' 至 ' + days[days.length - 1].name.slice(5)
}

function Trend({
  history,
  previous,
  metric,
  show,
  start,
  date,
  initialDaily = false,
}: ReportResult & { initialDaily?: boolean }) {
  const { field, label, unit } = metric
  const [compare, setCompare] = useState(true)
  const [daily, setDaily] = useState(initialDaily)
  const gradient = useId()
  const format = (v: number | null) => fmt(v, unit === '条' ? 0 : 2)
  const hasData = (day: ReportItem) =>
    field === 'alerts' ? day.issues.length > 0 || day.list.length > 0 : day.list.some((b) => b[field] != null)
  const hasCurrent = history.some(hasData)
  const hasPrior = previous.some(hasData)
  const data = history.map((day, i) => ({
    date: day.name,
    current: hasCurrent ? reading(day, field) : null,
    prior: hasPrior ? reading(previous[i], field) : null,
    priorDate: previous[i].name,
  }))
  const single = history.length === 1
  const tick = { fill: 'var(--at-muted)', fontSize: 12 }
  const barLabel = {
    formatter: (v: unknown) => fmt(v, 0),
    position: 'top' as const,
    fill: 'var(--at-ink)',
    fontSize: 12,
  }
  const exportDays = () =>
    csv(label + '_' + start + '_' + date, [
      [
        '本期日期',
        label + '（' + unit + '）',
        ...(compare ? ['上期日期', '上期' + label + '（' + unit + '）'] : []),
      ],
      ...data.map((d) => [d.date, format(d.current), ...(compare ? [d.priorDate, format(d.prior)] : [])]),
    ])

  return (
    <section className="report-box report-trend">
      <div className="chart-toolbar">
        <h2>
          {label}趋势 <small>（{unit}）</small>
        </h2>
        <div className="chart-choices" role="group" aria-label="趋势展示方式">
          <button type="button" aria-pressed={!daily} onClick={() => setDaily(false)}>
            <Icon name="ChartSpline" size={15} />
            趋势图
          </button>
          <button type="button" aria-label="按日查看明细" aria-pressed={daily} onClick={() => setDaily(true)}>
            <Icon name="ClipboardList" size={15} />
            逐日明细
          </button>
        </div>
      </div>
      <div className="chart-legend">
        <span title={start + ' 至 ' + date}>
          本期 <b>{range(history)}</b>
        </span>
        <label>
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) => setCompare(e.target.checked)}
            aria-label="对比上期"
          />
          <span title={previous[0].name + ' 至 ' + previous[previous.length - 1].name}>
            上期 <b>{hasPrior ? range(previous) : '暂无记录'}</b>
          </span>
        </label>
        {daily && (
          <button type="button" onClick={exportDays} aria-label="导出逐日明细" title="导出逐日明细">
            <Icon name="Download" size={16} />
          </button>
        )}
      </div>
      {daily ? (
        <div className="daily-list">
          <div className="daily-head">
            <span>本期日期</span>
            <span>
              {label}（{unit}）
            </span>
            {compare && (
              <>
                <span>上期日期</span>
                <span>
                  {label}（{unit}）
                </span>
              </>
            )}
          </div>
          {data.map((day, i) => (
            <div key={day.date}>
              <button type="button" onClick={() => show(history[i])}>
                <span>{day.date}</span>
                <b>{format(day.current)}</b>
              </button>
              {compare && (
                <button type="button" onClick={() => show(previous[i])}>
                  <span>{day.priorDate}</span>
                  <b>{format(day.prior)}</b>
                </button>
              )}
            </div>
          ))}
        </div>
      ) : !hasCurrent && !(compare && hasPrior) ? (
        <p className="chart-no-data">当前范围暂无{label}记录</p>
      ) : (
        <ChartFrame>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              throttledEvents={[]}
              margin={{ top: 21, right: 24, left: 0, bottom: 0 }}
              onClick={({ activeTooltipIndex }) => {
                const day = history[Number(activeTooltipIndex)]
                if (!single && activeTooltipIndex != null && day)
                  show(hasCurrent ? day : previous[Number(activeTooltipIndex)])
              }}
            >
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--series)" stopOpacity={0.38} />
                  <stop offset="1" stopColor="var(--series)" stopOpacity={0.015} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#314750" strokeDasharray="3 5" vertical={false} />
              <XAxis
                dataKey="date"
                padding={single ? undefined : { left: 10, right: 10 }}
                minTickGap={10}
                tickFormatter={(name) => (single && compare ? '本期 / 上期' : String(name).slice(5))}
                tick={tick}
                tickMargin={10}
                tickLine={false}
                axisLine={{ stroke: 'var(--at-line)' }}
              />
              <YAxis width={38} tick={tick} tickLine={false} axisLine={false} allowDecimals={unit === '吨'} />
              <Tooltip
                cursor={single ? { fill: '#ffffff08' } : { stroke: '#8ca9bb', strokeDasharray: '3 4' }}
                content={({ active, payload }) => {
                  const row: (typeof data)[number] | undefined = payload?.[0]?.payload
                  if (!active || !row) return null
                  return (
                    <div className="report-tooltip">
                      <strong>
                        {label}（{unit}）
                      </strong>
                      <span>
                        {row.date} <b>{format(row.current)}</b>
                      </span>
                      {compare && (
                        <span>
                          {row.priorDate} <b>{format(row.prior)}</b>
                        </span>
                      )}
                    </div>
                  )
                }}
                filterNull={false}
                isAnimationActive={false}
              />
              {single ? (
                <>
                  <Bar
                    dataKey="current"
                    name="本期"
                    onClick={() => show(history[0])}
                    label={barLabel}
                    maxBarSize={55}
                    radius={[5, 5, 0, 0]}
                    fill="var(--series)"
                    isAnimationActive={false}
                  />
                  {compare && (
                    <Bar
                      dataKey="prior"
                      name="上期"
                      onClick={() => show(previous[0])}
                      label={barLabel}
                      maxBarSize={55}
                      radius={[5, 5, 0, 0]}
                      fill="var(--prior)"
                      isAnimationActive={false}
                    />
                  )}
                </>
              ) : (
                <>
                  {compare && (
                    <Line
                      type="monotone"
                      dataKey="prior"
                      name="上期"
                      stroke="var(--prior)"
                      strokeDasharray="5 5"
                      strokeWidth={2}
                      activeDot={{ pointerEvents: 'none', r: 4 }}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="current"
                    name="本期"
                    stroke="var(--series)"
                    strokeWidth={2.75}
                    fill={`url(#${gradient})`}
                    fillOpacity={1}
                    dot={history.length <= 14 ? { r: 4, fill: '#0d1c24', strokeWidth: 2.25 } : false}
                    activeDot={{ r: 5, pointerEvents: 'none', fill: 'var(--series)', stroke: '#0d2229' }}
                    label={history.length <= 7 ? { ...barLabel, offset: 10 } : false}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </ChartFrame>
      )}
    </section>
  )
}

function Ranking({ ranking, metric, show }: ReportResult) {
  const { field, label, unit } = metric
  return (
    <section className="report-box rank-box">
      <div className="chart-toolbar">
        <h2>企业{label}排行</h2>
        <small>前 5 家</small>
      </div>
      {ranking.slice(0, 5).map((item) => (
        <button type="button" key={item.name} className="rank" onClick={() => show(item)}>
          <span className="bar">
            {item.name}
            <strong>
              {fmt(reading(item, field), unit === '吨' ? 2 : 0)} {unit}
            </strong>
          </span>
          <i style={{ width: (item[field] / (ranking[0][field] || 1)) * 100 + '%' }} />
        </button>
      ))}
      {!ranking.length && <p className="chart-no-data">当前范围暂无企业记录</p>}
    </section>
  )
}

export function ReportCharts({
  result,
  overview,
  initialDaily,
}: {
  result: ReportResult
  overview: boolean
  initialDaily?: boolean
}) {
  return (
    <div className="reportCharts" data-measure={result.metric.field} data-days={result.history.length}>
      <Trend {...result} initialDaily={initialDaily} />
      {overview ? <Composition {...result} /> : <Ranking {...result} />}
    </div>
  )
}
