import type { View } from '../../supervision/operations'
import { ReportView } from '../components/ReportView'

export default function TransportPage({ context }: View) {
  return <ReportView context={context} metric={{ field: 'handover', label: '交接量', unit: '吨' }} />
}
