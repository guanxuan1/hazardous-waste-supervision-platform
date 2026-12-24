import type { View } from '../../supervision/operations'
import { useReport, type ReportMetric, type ReportResult } from '../hooks/useReport'
import { Metrics } from './Metrics'
import { CompanyTable } from './CompanyTable'
import { ReportCharts } from './ReportCharts'

export function ReportView({ context, metric }: View & { metric: ReportMetric }) {
  const result = useReport(context, metric)
  return (
    <div className="stack lg-work">
      <Metrics context={context} />
      <ReportContent result={result} />
    </div>
  )
}
export function ReportContent({
  result,
  onMeasure,
  initialDaily,
}: {
  result: ReportResult
  onMeasure?: (index: number) => void
  initialDaily?: boolean
}) {
  return (
    <>
      <ReportCharts result={result} overview={!!onMeasure} initialDaily={initialDaily} />
      <CompanyTable
        title={result.title}
        rows={result.ranking}
        show={result.show}
        metric={onMeasure ? result.metric : undefined}
        onMeasure={onMeasure}
      />
      <div className="hint">
        按申报日期汇总同批次的最新数量，退回申报不计入。预警按生成日期汇总，办结率为其中已办结工单的占比。
      </div>
    </>
  )
}
