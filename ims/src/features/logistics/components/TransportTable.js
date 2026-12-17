import { btn } from '../../../components/operations/ui.js'
import { links, tons } from './shared.js'
import { actionFor, batchColumn, companyColumn, list, statusColumn, wasteColumn } from './BatchTable.js'

export function transportTable(c, title, rows, tripColumns, shortcut, visual) {
  const columns = [
    batchColumn(c),
    companyColumn,
    wasteColumn,
    ['申报量', (r) => tons(r.amount)],
    ...tripColumns,
    ['车辆', 'plate'],
    ['接收单位', 'destination'],
    statusColumn,
    [
      '操作',
      (r) =>
        links(
          actionFor(r, c),
          btn('详情', () => c.detail(r.id), 'ghost compact'),
        ),
    ],
  ]
  return list(c, title, rows, columns, shortcut, undefined, visual)
}
