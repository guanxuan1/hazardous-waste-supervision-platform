import type { View } from '../../supervision/operations'
import { ReportView } from '../components/ReportView'

export default function TreatmentPage({ context }: View) {
  return <ReportView context={context} metric={{ field: 'disposed', label: '处置量', unit: '吨' }} />
}
