import type { View } from '../../supervision/operations'
import { ReportView } from '../components/ReportView'

export default function RisksPage({ context }: View) {
  return <ReportView context={context} metric={{ field: 'alerts', label: '预警数', unit: '条' }} />
}
