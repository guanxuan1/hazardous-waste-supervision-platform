import { batchColumn, companyColumn, statusColumn } from '../../logistics/components/BatchTable.js'
import { jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTotals } from '../components/DisposalTable.js'
import { facilityCards } from '../components/FacilityCards.js'

export default function DestinationsPage(context) {
  const ledger = disposalLedger(context)
  const columns = [
    batchColumn(context),
    companyColumn,
    ['联单编号', 'manifest'],
    ['接收单位', 'destination'],
    ['签收量', (r) => tons(r.received)],
    ['处置方式', 'method'],
    ['回执编号', 'receipt'],
    statusColumn,
  ]
  return workArea(
    disposalTotals(context, ledger),
    facilityCards(
      context,
      ledger.arrived,
      '已签收',
      (r) => r.received || 0,
      (r) => r.received,
    ),
    disposalTable(context, '批次去向明细', ledger.arrived, columns, jump('查看回执', 'receipts')),
  )
}
