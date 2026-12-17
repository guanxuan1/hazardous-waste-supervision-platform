import { btn, fmt, kpis, sum } from '../../../components/operations/ui.js'
import { actionFor, list } from '../../logistics/components/BatchTable.js'
import { jump, links } from '../../logistics/components/shared.js'
import { receipt } from './ReceiptDialog.js'

export function disposalTotals({ arrived, seen, stock, done }) {
  return kpis([
    ['在途待接收', arrived.length - seen.length, '批', 'Truck'],
    ['累计签收量', fmt(sum(seen, 'received')), '吨', 'PackageCheck'],
    ['在库净重', fmt(sum(stock, 'received')), '吨', 'Warehouse'],
    ['累计处置量', fmt(sum(done, 'disposed')), '吨', 'Recycle'],
  ])
}

export function disposalTable(c, title, rows, columns, shortcut, { filterStatus = true } = {}) {
  const filters = [
    ['destination', '全部接收单位'],
    ['code', '全部废物代码'],
  ]
  if (filterStatus) filters.push(['status', '全部状态'])
  const actions = [
    '操作',
    (r) =>
      links(
        r.receipt ? btn('查看凭证', () => receipt(r, c), 'ghost compact') : actionFor(r, c),
        jump('溯源', 'trace', r.id),
      ),
  ]
  return list(c, title, rows, [...columns, actions], shortcut, filters)
}
