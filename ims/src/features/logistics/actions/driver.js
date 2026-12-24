import { isAwaitingReceipt } from '../domain/stages.js'

export function driverNext(r) {
  if (r.status === '在途') {
    if (isAwaitingReceipt(r)) return '待签收'
    return r.tripWait === '待同车取运完成' ? r.tripWait : '离开'
  }
  if (r.tripWait) return r.tripWait
  return !r.driverNode ? '接单' : r.driverNode === '接单' ? '到达' : '现场交接'
}
export function driverRecord(c, r, node) {
  c.form(
    '司机' + node + ' · ' + r.id,
    [
      {
        key: 'note',
        label: node === '异常' ? '异常地点与原因' : '现场备注',
        type: 'textarea',
        required: node === '异常',
        hint: r.plate + ' · ' + r.site + ' → ' + r.destination,
      },
    ],
    (v) => c.act('driverNode', 'batches', r.id, { node, ...v }),
    node === '异常' ? '上报并生成预警' : '确认' + node,
  )
}
