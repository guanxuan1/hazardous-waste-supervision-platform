import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import type { View } from '../../supervision/operations'
import { useReport } from '../hooks/useReport'
import { ReportContent } from '../components/ReportView'
import { measures } from '../components/Measures'
import { showReportDetail } from '../report-detail'
import { recorded, total } from '../metrics'
import { Panorama } from '../components/Panorama'
import { WaterRanking } from '../components/WaterRanking'
import { TrialBoard } from '../components/TrialBoard'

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
  return context.pageId === 'trial' ? <TrialBoard context={context} /> : <Overview context={context} />
}

function Overview({ context }: View) {
  const [active, select] = useState(0)
  const [plot, setPlot] = useState('分布')
  const [detail, showDetail] = useState<'report' | 'daily' | 'companies' | null>(null)
  const content = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    content.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [detail])
  const result = useReport(context, { ...measures[active], unit: '吨' })
  const batches = result.history.flatMap((day) => day.list)
  const disposed = batches.filter((r) => r.status === '已处置')
  const closed = disposed.filter((r) => r.evidence?.closed === true)
  const open = disposed.filter((r) => r.evidence?.closed !== true)
  const previous = result.previous.flatMap((day) => day.list)
  return (
    <div className="op-overview" data-measure={result.metric.field}>
      <section className="op-outcome" aria-label="闭环运营成果">
        <h3>闭环运营成果 · {closed.length} 批 · {fmt(total(closed, 'disposed'), 3)} 吨</h3>
        <small>按处置量统计本期申报中已处置、证据完整且工单办结的批次。下方各环节含未闭环批次。</small>
        <div className="flex">
          <button className="btn compact" disabled={!closed.length}
            onClick={() => showReportDetail(context, { name: '闭环批次', list: closed }, { field: 'disposed', label: '处置量', unit: '吨' })}>查看闭环批次</button>
          <button className="btn compact" disabled={!open.length}
            onClick={() => showReportDetail(context, { name: '处置后仍待核对', list: open }, { field: 'disposed', label: '处置量', unit: '吨' })}>处置后待核对 {open.length} 批</button>
        </div>
      </section>
      <div className="op-metrics" role="group" aria-label="批次分析指标">
        {measures.map(({ field, label, glyph }, i) => {
          const current = recorded(batches, field)
          const prior = recorded(previous, field)
          const value = current.length ? total(current, field) : null
          return (
            <button
              type="button"
              key={field}
              aria-pressed={active === i}
              aria-controls="measure-detail"
              onClick={() => select(i)}
            >
              <span className="op-caption">
                <Icon name={glyph} size={17} />
                {label}
                <small>{current.length} 批</small>
              </span>
              <span className="op-amount">
                <strong>{fmt(value)}</strong> 吨
                <Change value={value} prior={prior.length ? total(prior, field) : null} />
              </span>
            </button>
          )
        })}
      </div>
      {!detail && (
        <div className="op-switch" role="group" aria-label="切换图表">
          {['分布', '趋势', '构成', '排行', '去向'].map((name) => (
            <button key={name} aria-pressed={plot === name} onClick={() => setPlot(name)}>{name}</button>
          ))}
        </div>
      )}
      <section
        ref={content}
        id="measure-detail"
        data-plot={plot}
        className={detail ? 'stack lg-work analysis-overview' : 'op-stage'}
        aria-label={detail === 'companies' ? '废水量排行' : result.metric.label + '趋势与构成'}
      >
        {detail ? (
          <>
            <button className="btn ghost op-back" onClick={() => showDetail(null)}>
              返回分析大屏
            </button>
            {detail === 'companies' ? (
              <WaterRanking reports={context.waterGeneration} />
            ) : (
              <ReportContent result={result} onMeasure={select} initialDaily={detail === 'daily'} />
            )}
          </>
        ) : (
          <Panorama
            result={result}
            measure={measures[active]}
            detail={showDetail}
            open={context.detail}
            ranking={<WaterRanking reports={context.waterGeneration} expand={() => showDetail('companies')} />}
          />
        )}
      </section>
    </div>
  )
}
