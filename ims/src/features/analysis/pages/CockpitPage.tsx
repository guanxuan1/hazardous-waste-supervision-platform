import type { View } from '../../supervision/operations'
import { useReport } from '../hooks/useReport'
import { Metrics } from '../components/Metrics'
import { CollectionMap } from '../components/CollectionMap'
import { ZoneOverview } from '../components/ZoneOverview'
import { ReportContent } from '../components/ReportView'

export default function CockpitPage({ context }: View) {
  const result = useReport(context, { field: 'amount', label: '申报量', unit: '吨' })
  return (
    <div className="stack lg-work">
      <Metrics context={context} />
      <div className="double">
        <CollectionMap context={context} />
        <ZoneOverview history={result.history} />
      </div>
      <ReportContent result={result} />
    </div>
  )
}
