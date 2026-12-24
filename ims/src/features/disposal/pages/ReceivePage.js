import { esc, pct, tag } from '../../../components/operations/ui.js'
import { batchColumn, companyColumn, statusColumn } from '../../logistics/components/BatchTable.js'
import { info, jump, tons, workArea } from '../../logistics/components/shared.js'
import { disposalLedger } from '../domain/ledger.js'
import { disposalTable, disposalTotals } from '../components/DisposalTable.js'

function checkQuantity(row) {
  if (row.received == null) return esc(row.tripWait || '待签收')
  if (row.handover == null) return '待补证'
  return row.received === row.handover ? tag('一致') : tag('偏差 ' + pct(row))
}

export default function ReceivePage(context) {
  const ledger = disposalLedger(context)
  const columns = [
    batchColumn(context),
    companyColumn,
    ['车牌', 'plate'],
    ['接收单位', 'destination'],
    ['交接量', (r) => tons(r.handover)],
    ['签收量', (r) => tons(r.received)],
    ['量差核对', checkQuantity],
    statusColumn,
  ]
  return workArea(
    disposalTotals(context, ledger),
    info('签收后按本批次实收净重入库。签收与现场交接分别留存，存在计量差异时请核对原始记录。'),
    disposalTable(context, '签收登记', ledger.arrived, columns, jump('查看库存', 'stock')),
  )
}
