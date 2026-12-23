import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import type { View } from '../../supervision/operations'
import { useReport } from '../hooks/useReport'
import { ReportContent } from '../components/ReportView'
import { measures } from '../components/Measures'
import { reading, recorded, total } from '../metrics'

function Change({ value, prior }: { value: number | null; prior: number | null }) {
  if (prior == null || value == null) return <span>暂无可比数据</span>
  const diff = value - prior
  if (Math.abs(diff) < 0.0005) return <span>与上期持平</span>
  const delta = prior ? (Math.abs(diff / prior) * 100).toFixed(1) + '%' : fmt(Math.abs(diff)) + ' 吨'
  return (
    <span>
      较上期{' '}
      <b data-up={diff > 0}>
        {diff > 0 ? '↑' : '↓'} {delta}
      </b>
    </span>
  )
}

export default function AnalysisPage({ context }: View) {
  const [active, select] = useState(0)
  const result = useReport(context, { ...measures[active], unit: '吨' })
  const batches = result.history.flatMap((day) => day.list)
  const previous = result.previous.flatMap((day) => day.list)
  return (
    <div className="stack lg-work analysis-overview" data-measure={result.metric.field}>
      <div className="kpis measure-tabs" role="group" aria-label="趋势与排行指标">
        {measures.map(({ field, label, glyph }, i) => {
          const current = recorded(batches, field)
          const prior = recorded(previous, field)
          const value = current.length ? total(current, field) : null
          const daily = result.history.map((day) => reading(day, field))
          const peak = Math.max(0, ...daily.map((n) => n ?? 0))
          return (
            <button
              type="button"
              className="kpi"
              key={field}
              aria-pressed={active === i}
              aria-controls="measure-detail"
              onClick={() => select(i)}
            >
              <span className="measure-caption">
                <span>
                  <Icon name={glyph} size={17} />
                </span>
                {label}
                <small>{current.length} 批</small>
              </span>
              <span className="measure-amount">
                <strong>{fmt(value)}</strong> 吨
              </span>
              <span className="measure-comparison">
                <Change value={value} prior={prior.length ? total(prior, field) : null} />
                {peak > 0 && daily.length > 1 && (
                  <span className="measure-spark" aria-hidden="true">
                    {daily.map((v, index) => (
                      <i key={index} style={{ height: ((v ?? 0) / peak) * 100 + '%' }} />
                    ))}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <section id="measure-detail" className="stack" aria-label={result.metric.label + '趋势、构成与排行'}>
        <ReportContent result={result} onMeasure={select} />
      </section>
    </div>
  )
}
