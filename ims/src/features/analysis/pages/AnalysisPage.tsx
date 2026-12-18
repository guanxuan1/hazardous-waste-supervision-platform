import { useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import type { View } from '../../supervision/operations'
import { useReport } from '../hooks/useReport'
import { ReportContent } from '../components/ReportView'
import { measures } from '../components/Measures'

export default function AnalysisPage({ context }: View) {
  const [active, select] = useState(0)
  const detail = useRef<HTMLElement>(null)
  const metric = measures[active]
  const result = useReport(context, { ...metric, unit: '吨' })
  return (
    <div className="stack lg-work">
      <div className="kpis measure-tabs" role="group" aria-label="趋势与排行指标">
        {measures.map(({ field, label, glyph }, i) => {
          const value = result.history.reduce((n, row) => n + row[field], 0)
          return (
            <button
              type="button"
              className="kpi"
              key={field}
              aria-pressed={active === i}
              aria-controls="measure-detail"
              onClick={() => {
                select(i)
                detail.current?.focus({ preventScroll: true })
                detail.current?.scrollIntoView({ block: 'start' })
              }}
            >
              <span className="klabel">
                <Icon name={glyph} />
                {label}
                <Icon name={active === i ? 'CheckCircle2' : 'ChartSpline'} size={17} />
              </span>
              <strong>{fmt(value)}</strong> 吨
            </button>
          )
        })}
      </div>
      <section
        ref={detail}
        id="measure-detail"
        className="stack"
        aria-label={metric.label + '趋势与排行'}
        tabIndex={-1}
      >
        <ReportContent result={result} />
      </section>
    </div>
  )
}
