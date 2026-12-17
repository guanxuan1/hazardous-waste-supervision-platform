import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmt } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'
import type { ReportMetric } from '../hooks/useReport'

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
  return (
    <div className="double reportCharts">
      <section className="panel stack">
        <div className="bar">
          <h2>
            {label}趋势（{unit}）
          </h2>
          <small>
            {start} 至 {date}
          </small>
        </div>
        <div className="h-[236px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={history} margin={{ top: 22, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#e0ebe2" vertical={false} />
              <XAxis
                dataKey="name"
                tickFormatter={(name) => String(name).slice(5)}
                tick={{ fill: '#476657', fontSize: 12 }}
              />
              <YAxis width={52} tick={{ fill: '#476657', fontSize: 12 }} />
              <Tooltip cursor={{ fill: '#eef6eb' }} />
              <Bar
                dataKey={key}
                name={label}
                unit={unit}
                fill="#327c53"
                radius={[5, 5, 0, 0]}
                maxBarSize={52}
                isAnimationActive={false}
                label={history.length <= 14 ? { position: 'top', fill: '#335846', fontSize: 12 } : false}
                onClick={(_, idx) => show(history[idx])}
                style={{ cursor: 'pointer' }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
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
