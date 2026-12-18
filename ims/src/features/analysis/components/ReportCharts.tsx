import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmt } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'
import type { ReportMetric } from '../hooks/useReport'

// Keep the chart's space in the document while deferring Recharts' first layout until nearby.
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
    <div ref={host} className="report-plot h-[236px] w-full min-w-0">
      {ready && children}
    </div>
  )
}

export function ReportCharts({
  history,
  ranking,
  start,
  date,
  metric,
  show,
}: {
  history: ReportItem[]
  ranking: ReportItem[]
  start: string
  date: string
  metric: ReportMetric
  show: (item: ReportItem) => void
}) {
  const { field: key, label, unit } = metric
  // Reports coexist in the scrolling workspace. Each SVG needs its own paint server.
  const gradient = useId()
  const tick = { fill: 'var(--at-muted)', fontSize: 12 }
  return (
    <div className="double reportCharts" data-measure={key} data-days={history.length}>
      <section className="panel stack">
        <div className="bar">
          <h2>
            {label}趋势（{unit}）
          </h2>
          <small>
            {start} 至 {date}
          </small>
        </div>
        <ChartFrame>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={history} margin={{ top: 22, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--series)" />
                  <stop offset="1" stopColor="var(--at-blue)" stopOpacity={0.35} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--at-line)" strokeDasharray="3 5" vertical={false} />
              <XAxis
                dataKey="name"
                minTickGap={12}
                tickFormatter={(name) => String(name).slice(5)}
                tick={tick}
                tickLine={false}
                axisLine={{ stroke: 'var(--at-line)' }}
              />
              <YAxis width={52} tick={tick} tickLine={false} axisLine={false} />
              <Tooltip
                formatter={(value) => fmt(Number(value), unit === '吨' ? 2 : 0)}
                cursor={{ fill: 'var(--series)', fillOpacity: 0.08, stroke: 'none' }}
                contentStyle={{
                  background: '#08151df2',
                  border: '1px solid var(--at-line)',
                  borderRadius: 10,
                  color: 'var(--at-ink)',
                }}
                itemStyle={{ color: 'var(--series)' }}
                isAnimationActive={false}
              />
              <Bar
                dataKey={key}
                name={label}
                unit={unit}
                fill={`url(#${gradient})`}
                activeBar={{ fill: 'var(--series)' }}
                radius={[5, 5, 0, 0]}
                maxBarSize={52}
                isAnimationActive={false}
                label={
                  history.length <= 14
                    ? {
                        formatter: (value: unknown) => fmt(Number(value), 0),
                        position: 'top',
                        fill: 'var(--at-ink)',
                        fontSize: 12,
                      }
                    : false
                }
                onClick={(_, idx) => show(history[idx])}
                style={{ cursor: 'pointer' }}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
        <details>
          <summary className="cursor-pointer text-sm">按日查看明细</summary>
          {history.map((item) => (
            <button key={item.name} className="btn hit" onClick={() => show(item)}>
              {item.name}　{fmt(item[key], 0)} {unit}
            </button>
          ))}
        </details>
      </section>
      <section className="panel stack">
        <h2>企业{label}排行</h2>
        {ranking.slice(0, 5).map((item) => (
          <button key={item.name} className="rank" onClick={() => show(item)}>
            <span className="bar">
              {item.name}
              <strong>
                {fmt(item[key], 0)} {unit}
              </strong>
            </span>
            <i style={{ width: (item[key] / (ranking[0][key] || 1)) * 100 + '%' }} />
          </button>
        ))}
        {!ranking.length && <p>暂无数据</p>}
      </section>
    </div>
  )
}
