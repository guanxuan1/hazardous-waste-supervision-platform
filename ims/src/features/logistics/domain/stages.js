export const workflow = {
  已批准: ['book', '预约收运', '企业经办人'],
  待派车: ['assign', '派车', '调度员'],
  已派车: ['handover', '现场交接', '驾驶员'],
  在途: ['receive', '到厂签收', '处置员'],
  已签收: ['dispose', '登记处置', '处置员'],
}

export const stages = [...Object.keys(workflow), '已处置']

export const canDispatch = (c, row) => c.can('调度员') || row?.canDispatch === true
export const canBook = (c, row) => c.can('企业经办人') || canDispatch(c, row)

// Only historical in-transit records can lack both the trip id and driver feedback.
export const isAwaitingReceipt = (row) =>
  row.status === '在途' && !row.tripWait && (row.driverNode === '离开' || (!row.tripId && !row.driverNode))

export function canProcess(step, c, row) {
  if (step[0] === 'book') return canBook(c)
  if (step[0] === 'assign') return canDispatch(c, row)
  if (!c.can(step[2])) return false
  if (step[0] === 'handover') return row.driverNode === '到达' && !row.tripWait
  if (step[0] === 'receive') return isAwaitingReceipt(row)
  return true
}

// Promote a deep-linked batch without changing the order of other records in the snapshot.
export const stageRows = (rows, statuses, id) =>
  rows
    .filter((r) => statuses.includes(r.status))
    .sort(
      (a, b) =>
        Number(b.id === id) - Number(a.id === id) ||
        statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
        String(b.date).localeCompare(String(a.date)),
    )
