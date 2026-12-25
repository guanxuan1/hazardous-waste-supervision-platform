import { btn, delta, pct } from '../../../components/operations/ui.js'
import { weights, tons } from '../../shared/weights.js'
import { card, facts, feature } from '../../shared/record-cards.js'

function detail(c, r, all) {
  switch (c.page) {
    case 'receive':
      return (
        weights(
          r,
          [
            ['交接', 'handover'],
            ['签收', 'received'],
          ],
          all,
        ) +
        facts([
          ['车牌', r.plate],
          [
            '量差核对',
            r.received == null
              ? r.tripWait || '待签收'
              : r.handover == null
                ? '待补证'
                : delta(r)
                  ? '偏差 ' + pct(r)
                  : '一致',
          ],
        ])
      )
    case 'stock':
      return (
        weights(
          r,
          [
            ['入库', 'received'],
            ['出库', 'disposed'],
          ],
          all,
        ) +
        facts([
          ['结存量', tons(Math.max(0, r.received - (r.disposed ?? 0)))],
          ['废物代码', r.code],
        ])
      )
    case 'receipts':
      return (
        feature('FileCheck2', '处置回执 · 本地登记', r.receipt, r.method) +
        facts([
          ['联单编号', r.manifest || '待关联'],
          ['处置量', tons(r.disposed)],
        ])
      )
    case 'destinations':
      return (
        feature('Navigation', '最终去向', r.destination, r.method || '待登记处置') +
        facts([
          ['签收量', tons(r.received)],
          ['回执编号', r.receipt || '待登记'],
        ])
      )
    default:
      return (
        feature(
          'Recycle',
          r.method || '待登记处置',
          r.disposed == null ? '待处置' : tons(r.disposed),
          '签收量 ' + tons(r.received),
        ) +
        facts([
          ['回执编号', r.receipt || '待登记'],
          ['废物代码', r.code],
        ])
      )
  }
}

export function disposalCards(c, actions) {
  const names = {
    receive: '签收卡',
    stock: '库存卡',
    disposal: '处置卡',
    reuse: '利用卡',
    receipts: '凭证卡',
    destinations: '去向卡',
  }
  return {
    presentation: 'record',
    label: names[c.page],
    icon: c.page === 'receipts' ? 'FileCheck2' : 'PackageCheck',
    size: 9,
    focus: c.pageId,
    render: (rows, all) =>
      `<div class="batch-deck record-deck">${rows
        .map((r) =>
          card(c, r, {
            title: r.company,
            sub: [r.waste, c.page === 'destinations' ? r.manifest : r.destination]
              .filter(Boolean)
              .join(' · '),
            status: c.page === 'stock' ? (r.received > (r.disposed ?? 0) ? '在库' : '已出库') : r.status,
            body: detail(c, r, all),
            tone: r.status === '在途' ? 'blue' : r.status === '已签收' ? 'violet' : 'teal',
            foot: btn('批次详情', () => c.detail(r.id), 'compact ghost'),
            actions: actions(r),
          }),
        )
        .join('')}</div>`,
  }
}
