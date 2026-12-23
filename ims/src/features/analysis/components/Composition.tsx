import { useState } from 'react'
import { fmt } from '../../../components/operations/ui.js'
import type { Batch } from '../../supervision/api/supervision.api'
import type { ReportResult } from '../hooks/useReport'
import { recorded, total } from '../metrics'

const colors = ['#4de1c1', '#629bff', '#b497ff', '#ffc378', '#f693a8', '#92df80']

export function Composition({ history, metric, show }: ReportResult) {
  const [dimension, groupBy] = useState<'waste' | 'zone'>('waste')
  const [hover, highlight] = useState('')
  const { field, label } = metric
  if (field === 'alerts') return null
  const batches = history.flatMap((day) => day.list)
  const rows = recorded(batches, field)
  const sum = total(rows, field)
  const groups = new Map<string, Batch[]>()
  for (const batch of rows) {
    const name = batch[dimension] || '未登记'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(batch)
  }

  // Keep colors stable when the user changes the measure and the ranking shifts.
  const names = [...new Set(batches.map((b) => b[dimension] || '未登记'))].sort()
  const items = [...groups.keys()]
    .map((name) => {
      const list = groups.get(name)!
      const weight = total(list, field)
      const percent = sum ? (weight / sum) * 100 : 0
      return { name, list, weight, percent, color: colors[names.indexOf(name) % colors.length] }
    })
    .sort((a, b) => b.weight - a.weight)
  const selected = items.find((item) => item.name === hover)
  let offset = 0

  return (
    <section className="report-box report-composition">
      <div className="chart-toolbar">
        <h2>{label}构成</h2>
        <div className="chart-choices" role="group" aria-label="构成维度">
          <button type="button" aria-pressed={dimension === 'waste'} onClick={() => groupBy('waste')}>
            废物类别
          </button>
          <button type="button" aria-pressed={dimension === 'zone'} onClick={() => groupBy('zone')}>
            园区
          </button>
        </div>
      </div>
      {!items.length ? (
        <p className="chart-no-data">当前范围暂无{label}记录</p>
      ) : (
        <div className="mix-body">
          <div className="mix-ring" aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none" onMouseLeave={() => highlight('')}>
              <circle cx="100" cy="100" r="95" stroke="#29454e" strokeDasharray="1 4" />
              <circle cx="100" cy="100" r="77" stroke="#1c333e" strokeWidth="25" />
              {items.map((item) => {
                const start = offset
                offset += item.percent
                if (item.percent <= 0) return null
                const gap = item.percent >= 100 ? 0 : Math.min(0.76, item.percent / 6)
                return (
                  <circle
                    key={item.name}
                    cx="100"
                    cy="100"
                    r="77"
                    pathLength="100"
                    transform="rotate(-90 100 100)"
                    stroke={item.color}
                    strokeWidth={item === selected ? 30 : 25}
                    strokeDasharray={`${item.percent - gap} 100`}
                    strokeDashoffset={-start - gap / 2}
                    opacity={!selected || selected === item ? 1 : 0.38}
                    onMouseEnter={() => highlight(item.name)}
                    onClick={() => show(item)}
                  />
                )
              })}
            </svg>
            <span>
              <strong>{fmt(selected?.weight ?? sum)}</strong>
              {selected?.name ?? '合计'}（吨）
            </span>
          </div>
          <div className="mix-legend">
            {items.map((item) => (
              <button
                key={item.name}
                type="button"
                aria-haspopup="dialog"
                onClick={() => show(item)}
                onMouseEnter={() => highlight(item.name)}
                onMouseLeave={() => highlight('')}
                onFocus={() => highlight(item.name)}
                onBlur={() => highlight('')}
              >
                <i style={{ background: item.color }} />
                <span>{item.name}</span>
                <b>{sum ? item.percent.toFixed(1) + '%' : '—'}</b>
                <small>
                  {fmt(item.weight)} 吨 · {item.list.length} 批
                </small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
