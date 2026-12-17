export const workflow = {
  已批准: ['book', '预约收运', '企业经办人'],
  待派车: ['assign', '派车', '调度员'],
  已派车: ['handover', '现场交接', '驾驶员'],
  在途: ['receive', '到厂签收', '处置员'],
  已签收: ['dispose', '登记处置', '处置员'],
}

export const stages = [...Object.keys(workflow), '已处置']

export const canProcess = (step, c) => c.can(step[2]) || (step[0] === 'book' && c.can('调度员'))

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
