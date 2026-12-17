import type { View } from '../../supervision/operations'
import { ReportView } from '../components/ReportView'

export default function GenerationPage({ context }: View) {
  return <ReportView context={context} metric={{ field: 'amount', label: '申报量', unit: '吨' }} />
}
