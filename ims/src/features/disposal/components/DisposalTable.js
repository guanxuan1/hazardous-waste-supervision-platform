import { btn, fmt, kpis, metricURL, sum } from '../../../components/operations/ui.js'
import { actionFor, list } from '../../logistics/components/BatchTable.js'
import { jump, links } from '../../logistics/components/shared.js'
import { receipt } from './ReceiptDialog.js'
import { disposalCards } from './DisposalCards.js'
import { facilityFor } from '../domain/ledger.js'

// Only a facility limits the aggregate. A highlighted batch must not narrow it.
export function disposalTarget(c, page, name, status) {
  if (c.page === page) return status ? { filter: { status } } : {}
  const facility = facilityFor(c)
  const path = facility ? page + '/' + facility.id : page
  return metricURL(path, name)
}

export function disposalTotals(c, { arrived, seen, stock, done }) {
  const measures = [
    [['在途待接收', arrived.length - seen.length, '批', 'Truck'], 'receive', '在途'],
    [['累计签收量', fmt(sum(seen, 'received')), '吨', 'PackageCheck'], 'stock'],
    [['在库净重', fmt(sum(stock, 'received')), '吨', 'Warehouse'], 'stock', '已签收'],
    [['累计处置量', fmt(sum(done, 'disposed')), '吨', 'Recycle'], 'disposal', '已处置'],
  ]
  return kpis(
    measures.map(([item]) => item),
    measures.map(([[name], page, status]) => disposalTarget(c, page, name, status)),
  )
}

export function disposalTable(c, title, rows, columns, shortcut, { filterStatus = true } = {}) {
  const filters = [
    ['destination', '全部接收单位'],
    ['code', '全部废物代码'],
  ]
  if (filterStatus) {
    const status =
      c.pageId === 'incoming'
        ? '在途'
        : c.pageId === 'available'
          ? '已签收'
          : c.pageId === 'processed'
            ? '已处置'
            : ''
    filters.push([
      'status',
      '全部状态',
      status
        ? { initial: status, values: Array.from(new Set([status, ...rows.map((r) => r.status)])) }
        : undefined,
    ])
  }
  const actions = [
    '操作',
    (r) =>
      links(
        r.receipt ? btn('查看凭证', () => receipt(r, c), 'ghost compact') : actionFor(r, c),
        jump('溯源', 'traceability', r.batchNo || r.id),
      ),
  ]
  const facility = facilityFor(c)
  const tools = facility ? jump('显示全部', c.page) + shortcut : shortcut
  return list(
    c,
    facility ? facility.name : title,
    rows,
    [...columns, actions],
    tools,
    filters,
    disposalCards(c, actions[1]),
  )
}
