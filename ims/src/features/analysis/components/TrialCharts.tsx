import { useState, type CSSProperties } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { orderList, palette, stages, type Metric, type Trial } from '../trial'

export const tint = (color: string) => ({ '--tone': color }) as CSSProperties
type ChartProps = { report: Trial; show: (metric: Metric) => void }

export function Gauge({ metric: m, icon }: { metric: Metric; icon: string }) {
  const progress = m.rows.length ? m.count / m.rows.length : 0
  return (
    <span className="tr-gauge">
      <svg viewBox="0 0 90 90" fill="none" aria-hidden="true">
        <circle
          cx="45"
          cy="45"
          r="42"
          stroke="currentColor"
          strokeOpacity=".55"
          strokeDasharray="1 4.5"
          strokeWidth="3"
        />
        <circle cx="45" cy="45" r="35" stroke="currentColor" strokeOpacity=".14" strokeWidth="5" />
        {!!progress && (
          <circle
            cx="45"
            cy="45"
            r="35"
            transform="rotate(-90 45 45)"
            stroke="currentColor"
            pathLength="100"
            strokeDasharray={progress * 100 + ' 100'}
            strokeLinecap="round"
            strokeWidth="5"
          />
        )}
        <circle
          cx="45"
          cy="45"
          r="28"
          fill="currentColor"
          fillOpacity=".09"
          stroke="currentColor"
          strokeOpacity=".25"
        />
      </svg>
      <Icon name={icon} size={24} />
    </span>
  )
}

export function FlowOrbit({ report: { items }, show }: ChartProps) {
  const series = stages.map(([name, test]) => ({ name, list: items.filter(test) }))
  return (
    <section className="tr-box tr-orbit">
      <div className="tr-line">
        <h2>全流程订单</h2>
        <small>各环节已登记单量</small>
      </div>
      <div className="tr-wheel">
        <svg viewBox="-170 -170 340 340" fill="none" aria-hidden="true">
          <circle r="152" stroke="#72c6ea" strokeOpacity=".45" strokeDasharray="1 7" strokeWidth="5" />
          <circle r="142" stroke="#397395" strokeDasharray="2 4" />
          <circle r="101" stroke="#326587" />
          <circle r="72" stroke="#65eadd" strokeOpacity=".28" strokeDasharray="2 5" strokeWidth="6" />
          <circle r="60" stroke="#55ffe7" strokeOpacity=".5" fill="#082638" />
          <g className="tr-spin">
            <circle r="65" stroke="#66fce8" strokeDasharray="54 82.1" strokeWidth="2" />
          </g>
          {series.map(({ name, list }, i) => {
            const fraction = items.length ? list.length / items.length : 0
            return (
              <g key={name} transform={'rotate(' + (i * 60 - 60) + ')'} stroke={palette[i]}>
                <circle
                  r="84"
                  strokeWidth="7"
                  strokeOpacity=".13"
                  pathLength="360"
                  strokeDasharray="54 306"
                  transform="rotate(-27)"
                />
                {fraction > 0 && (
                  <circle
                    r="84"
                    strokeWidth="7"
                    pathLength="360"
                    strokeDasharray={54 * fraction + ' 360'}
                    transform="rotate(-27)"
                  />
                )}
                {Array.from({ length: 25 }, (_, j) => {
                  const active = (j + 0.5) / 25 <= fraction
                  return (
                    <g key={j} transform={'rotate(' + (j - 12) * 2.16 + ')'} opacity={active ? 1 : 0.16}>
                      <path
                        d={'M95 0 H' + (103 + Math.min(1, Math.max(0, fraction * 25 - j) / 8) * 26)}
                        strokeWidth="2.4"
                      />
                      <circle cx="134" r="1" fill={palette[i]} />
                    </g>
                  )
                })}
                <path d="M143 0 H168" strokeWidth="1.4" />
                <circle cx="144" r="3" fill={palette[i]} />
              </g>
            )
          })}
        </svg>
        <button className="tr-hub" onClick={() => show(orderList(items))}>
          <strong>{items.length}</strong>本期订单
        </button>
        {series.map(({ name, list }, i) => (
          <button
            key={name}
            className={'tr-stage pos-' + i}
            style={tint(palette[i])}
            onClick={() => show(orderList(list, name))}
          >
            <span>{name}</span>
            <strong>{list.length}</strong> 单
          </button>
        ))}
      </div>
    </section>
  )
}

export function DailyChart({ report, show }: ChartProps) {
  const [index, select] = useState(2)
  const days = report.daily.map((day) => {
    const m = day.metric(index)
    const value = parseFloat(m.value)
    return { ...day, m, value }
  })
  const peak = Math.max(1, ...days.map((d) => d.items.length))
  const max = index === 5 ? Math.max(1, ...days.map((d) => d.value || 0)) : 100
  const interval = Math.ceil(days.length / 8)
  return (
    <section className="tr-box tr-history">
      <div className="tr-line">
        <h2>每日趋势</h2>
        <span className="tr-key">订单量</span>
        <select aria-label="趋势指标" value={index} onChange={(e) => select(+e.target.value)}>
          {report.cards.map(
            (c, i) =>
              i > 0 && (
                <option key={c.key} value={i}>
                  {c.name}
                </option>
              ),
          )}
        </select>
      </div>
      <div className="tr-chart">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {days.map(({ value, date }, i) => {
            const prev = days[i - 1]?.value
            return (
              Number.isFinite(value) &&
              Number.isFinite(prev) && (
                <line
                  key={date}
                  x1={((i - 0.5) * 100) / days.length}
                  x2={((i + 0.5) * 100) / days.length}
                  y1={100 - (prev * 100) / max}
                  y2={100 - (value * 100) / max}
                  stroke="#54f6d0"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              )
            )
          })}
        </svg>
        {days.map(({ date, m, items, value }, i) => {
          const valid = Number.isFinite(value)
          const text = date + '　' + items.length + ' 单 · ' + m.name + ' ' + (valid ? m.value : '无样本')
          return (
            <button
              key={date}
              title={text}
              aria-label={text}
              onClick={() => {
                if (!valid && !m.excluded.length) return show(orderList(items, date + ' 订单'))
                show({ ...m, name: date + ' · ' + m.name })
              }}
            >
              <span style={{ height: (items.length * 86) / peak + '%' }}>
                {days.length <= 14 && <b>{items.length}</b>}
              </span>
              {valid && <i style={{ bottom: (value * 100) / max + '%' }} />}
              {i % interval === 0 && <small>{date.slice(5)}</small>}
            </button>
          )
        })}
        {days.some((d) => Number.isFinite(d.value)) && (
          <aside>
            {max.toFixed(1).replace(/\.0$/, '')}
            {index === 5 ? ' 分' : '%'}
          </aside>
        )}
        {!days.some((d) => Number.isFinite(d.value)) && <em>本期无指标样本，仅展示订单量</em>}
      </div>
    </section>
  )
}
