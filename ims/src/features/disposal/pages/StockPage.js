import { esc, tag } from '../../../components/operations/ui.js'
import { batchColumn, companyColumn, wasteColumn } from '../../logistics/components/BatchTable.js'
import { jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTotals } from '../components/DisposalTable.js'
import { facilityCards } from '../components/FacilityCards.js'

const inventory = (row) => Math.max(0, row.received - (row.disposed || 0))

export default function StockPage(context) {
  const ledger = disposalLedger(context)
  const columns = [
    batchColumn(context),
    companyColumn,
    wasteColumn,
    ['接收单位', 'destination'],
    ['入库台账编号', (r) => esc(r.batchLinks?.['入库台账']?.[0] || '—')],
    ['外部入库单', 'inboundNo'],
    ['入库量', (r) => tons(r.received)],
    ['出库量', (r) => tons(r.disposed)],
    ['结存量', (r) => tons(inventory(r))],
    ['库存状态', (r) => tag(inventory(r) > 0 ? '在库' : '已出库')],
  ]
  return workArea(
    disposalTotals(context, ledger),
    facilityCards(context, ledger.seen, '在库', inventory),
    disposalTable(context, '批次出入库台账', ledger.seen, columns, jump('处置记录', 'disposal')),
  )
}
