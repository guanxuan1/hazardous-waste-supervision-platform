import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'

export const measures = [
  { field: 'amount', label: '申报量', glyph: 'PackageOpen' },
  { field: 'handover', label: '交接量', glyph: 'Truck' },
  { field: 'received', label: '签收量', glyph: 'PackageCheck' },
  { field: 'disposed', label: '处置量', glyph: 'Recycle' },
] as const

export function CompanyCard({ row, peak, open }: { row: ReportItem; peak: number; open: () => void }) {
  return (
    <button type="button" className="batch-card company-chart" onClick={open}>
      <span className="service-title">
        {row.name}
        <Icon name="ArrowUpRight" />
      </span>
      <span className="mass-pairs">
        {measures.map(({ field, label }) => (
          <span key={field} data-weight={field}>
            <span>{label}</span>
            <i>
              <b style={{ width: (100 * row[field]) / peak + '%' }} />
            </i>
            <strong>{fmt(row[field])} 吨</strong>
          </span>
        ))}
      </span>
      <span className="batch-foot">
        <span>预警 {row.alerts} 条</span>
        <span>工单办结率 {row.alerts ? ((row.closed / row.alerts) * 100).toFixed(1) + '%' : '—'}</span>
      </span>
    </button>
  )
}
