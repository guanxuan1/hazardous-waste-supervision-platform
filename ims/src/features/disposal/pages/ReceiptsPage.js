import { batchColumn, companyColumn } from '../../logistics/components/BatchTable.js'
import { jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTotals } from '../components/DisposalTable.js'

export default function ReceiptsPage(context) {
  const ledger = disposalLedger(context)
  const receipts = ledger.done.filter((r) => r.receipt)
  const columns = [
    ['回执编号', 'receipt'],
    ['联单编号', 'manifest'],
    batchColumn(context),
    companyColumn,
    ['接收单位', 'destination'],
    ['处置方式', 'method'],
    ['处置量', (r) => tons(r.disposed)],
  ]
  return workArea(
    disposalTotals(context, ledger),
    disposalTable(context, '已登记处置凭证', receipts, columns, jump('查询去向', 'destinations'), {
      filterStatus: false,
    }),
  )
}
