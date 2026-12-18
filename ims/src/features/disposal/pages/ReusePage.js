import { fmt, kpis, sum } from '../../../components/operations/ui.js'
import { batchColumn, companyColumn, wasteColumn } from '../../logistics/components/BatchTable.js'
import { jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTarget } from '../components/DisposalTable.js'
import { facilityCards } from '../components/FacilityCards.js'

export default function ReusePage(context) {
  const { done } = disposalLedger(context)
  const reuse = done.filter((r) => /利用|回收|再生/.test(r.method || ''))
  const quantity = sum(reuse, 'disposed')
  const total = sum(done, 'disposed')
  const columns = [
    batchColumn(context),
    companyColumn,
    wasteColumn,
    ['签收量', (r) => tons(r.received)],
    ['处置量', (r) => tons(r.disposed)],
    ['利用单位', 'destination'],
    ['回执编号', 'receipt'],
  ]
  return workArea(
    kpis(
      [
        ['资源化利用批次', reuse.length, '批', 'Layers'],
        ['利用量', fmt(quantity), '吨', 'Recycle'],
        ['占累计处置量', total ? ((quantity * 100) / total).toFixed(1) : '—', '%', 'ChartPie'],
        ['利用单位', new Set(reuse.map((r) => r.destination)).size, '家', 'Building2'],
      ],
      [
        {},
        { match: (r) => r.disposed != null },
        disposalTarget(context, 'disposal', '累计处置量'),
        { group: 'destination' },
      ],
    ),
    facilityCards(
      context,
      reuse,
      '利用',
      (r) => r.disposed,
      (r) => r.received,
    ),
    disposalTable(context, '资源化利用台账', reuse, columns, jump('登记处置', 'disposal'), {
      filterStatus: false,
    }),
  )
}
