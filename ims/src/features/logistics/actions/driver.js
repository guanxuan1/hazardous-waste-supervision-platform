export function driverNext(r) {
  if (r.status === '在途') return r.driverNode === '离开' ? '待签收' : '离开'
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
