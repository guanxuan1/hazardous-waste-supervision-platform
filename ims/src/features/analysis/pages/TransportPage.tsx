import type { View } from '../../supervision/operations'
import { ReportContent } from '../components/ReportView'
import { Metrics } from '../components/Metrics'
import { useReport } from '../hooks/useReport'
import { ExecutionReport } from '../components/ExecutionReport'

export default function TransportPage({ context }: View) {
  const result = useReport(context, { field: 'handover', label: '交接量', unit: '吨' })
  return (
    <div className="stack lg-work">
      <Metrics context={context} />
      <ExecutionReport context={context} history={result.history} />
      <ReportContent result={result} />
    </div>
  )
}
