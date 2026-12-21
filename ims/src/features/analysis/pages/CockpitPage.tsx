import type { View } from '../../supervision/operations'
import { useReport } from '../hooks/useReport'
import { Metrics } from '../components/Metrics'
import { DongguanMap } from '../components/DongguanMap'
import { CollectionMap } from '../components/CollectionMap'
import { ZoneOverview } from '../components/ZoneOverview'
import { ReportContent } from '../components/ReportView'

export default function CockpitPage({ context }: View) {
  const result = useReport(context, { field: 'amount', label: '申报量', unit: '吨' })
  const city = context.data.companies.some((c) => c.scenario === 'dongguan')
  return (
    <div className="stack lg-work">
      <Metrics context={context} />
      {city && <DongguanMap context={context} />}
      <div className={city ? 'stack' : 'double'}>
        {!city && <CollectionMap context={context} />}
        <ZoneOverview history={result.history} />
      </div>
      <ReportContent result={result} />
    </div>
  )
}
