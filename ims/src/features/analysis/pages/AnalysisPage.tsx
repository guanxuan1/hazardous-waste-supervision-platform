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
  const [detail, showDetail] = useState<'report' | 'daily' | 'companies' | null>(null)
  const overview = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!overview.current?.getClientRects().length) return
    const target =
      detail === 'companies'
        ? overview.current.querySelector('.company-ranking')
        : overview.current.closest('.fleet-shell')
    target?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [detail])
  const result = useReport(context, { ...measures[active], unit: '吨' })
  const batches = result.history.flatMap((day) => day.list)
  const disposed = batches.filter((r) => r.status === '已处置')
  const closed = disposed.filter((r) => r.evidence?.closed === true)
  const open = disposed.filter((r) => r.evidence?.closed !== true)
  const previous = result.previous.flatMap((day) => day.list)
  return (
    <div ref={overview} className="op-overview" data-measure={result.metric.field}>
      <section className="panel stack" aria-label="闭环运营成果">
        <div className="bar">
          <h3>闭环运营成果 · {closed.length} 批 · {fmt(total(closed, 'disposed'), 3)} 吨</h3>
          <div className="flex">
            <button className="btn compact" disabled={!closed.length}
              onClick={() => showReportDetail(context, { name: '闭环批次', list: closed }, { field: 'disposed', label: '处置量', unit: '吨' })}>查看闭环批次</button>
            <button className="btn compact" disabled={!open.length}
              onClick={() => showReportDetail(context, { name: '处置后仍待核对', list: open }, { field: 'disposed', label: '处置量', unit: '吨' })}>处置后待核对 {open.length} 批</button>
          </div>
        </div>
        <small>仅汇总当前申报周期内已处置、证据完整且工单办结的批次，按处置量计。下方展示各环节进度，包含未闭环批次。</small>
      </section>
      <div className="op-metrics" role="group" aria-label="趋势与排行指标">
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
      <section
        id="measure-detail"
        className={detail ? 'stack lg-work analysis-overview' : 'op-stage'}
        aria-label={result.metric.label + '趋势、构成与排行'}
      >
        {detail ? (
          <>
            <button className="btn ghost op-back" onClick={() => showDetail(null)}>
              返回分析大屏
            </button>
            <ReportContent result={result} onMeasure={select} initialDaily={detail === 'daily'} />
          </>
        ) : (
          <Panorama result={result} measure={measures[active]} detail={showDetail} open={context.detail} />
        )}
      </section>
    </div>
  )
}
