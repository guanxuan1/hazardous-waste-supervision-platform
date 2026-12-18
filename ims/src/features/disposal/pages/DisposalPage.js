import { batchColumn, companyColumn, statusColumn } from '../../logistics/components/BatchTable.js'
import { info, jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTotals } from '../components/DisposalTable.js'

export default function DisposalPage(context) {
  const ledger = disposalLedger(context)
  const columns = [
    batchColumn(context),
    companyColumn,
    ['接收单位', 'destination'],
    ['签收量', (r) => tons(r.received)],
    ['处置量', (r) => tons(r.disposed)],
    ['处置方式', 'method'],
    ['回执编号', 'receipt'],
    statusColumn,
  ]
  return workArea(
    disposalTotals(context, ledger),
    info('登记处置会按当前签收量全量出库，同时关联回执。监管工单由复核员另行核验。'),
    disposalTable(context, '处置与待处理批次', ledger.seen, columns, jump('查看回执', 'receipts')),
  )
}
