import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import { reading, type ReportItem, type Weight } from '../metrics'

export const measures = [
  { field: 'amount', label: '申报量', glyph: 'PackageOpen' },
  { field: 'handover', label: '交接量', glyph: 'Truck' },
  { field: 'received', label: '签收量', glyph: 'PackageCheck' },
  { field: 'disposed', label: '处置量', glyph: 'Recycle' },
] as const

export function companyWeight(row: ReportItem, field: Weight, ranked: boolean) {
  if (!ranked) return row[field]
  // Companies with only alerts in this period have no measured tonnage.
  return row.list.length ? reading(row, field) : null
}

type CardProps = { row: ReportItem; peak: number; open: () => void; rank?: number }
export function CompanyCard({ row, peak, open, rank }: CardProps) {
  return (
    <button type="button" className="batch-card company-chart" onClick={open}>
      <span className="service-title">
        {rank && <span className="company-position">{rank}</span>}
        {row.name}
        <Icon name="ArrowUpRight" />
      </span>
      <span className="mass-pairs">
        {measures.map(({ field, label }) => {
          const value = companyWeight(row, field, rank != null)
          return (
            <span key={field} data-weight={field}>
              <span>{label}</span>
              <i>
                <b style={{ width: (100 * row[field]) / peak + '%' }} />
              </i>
              <strong>{value == null ? '—' : fmt(value) + ' 吨'}</strong>
            </span>
          )
        })}
      </span>
      <span className="batch-foot">
        <span>预警 {row.alerts} 条</span>
        <span>工单办结率 {row.alerts ? ((row.closed / row.alerts) * 100).toFixed(1) + '%' : '—'}</span>
      </span>
    </button>
  )
}
