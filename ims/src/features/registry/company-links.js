export const related = [
  ['sites', '产废点'],
  ['devices', '设备'],
  ['people', '人员'],
  ['contracts', '合同'],
]

export function companyRows(data) {
  const totals = new Map(data.companies.map(({ name }) => [
    name, { sites: 0, devices: 0, people: 0, contracts: 0, batches: 0, received: 0, receipts: [] },
  ]))
  for (const key of [...related.map(([key]) => key), 'batches']) {
    for (const item of data[key]) {
      // Both parties see the same contract or batch, once per company.
      for (const name of new Set([item.company, item.destination])) {
        const row = totals.get(name)
        if (!row) continue
        row[key]++
        if (key !== 'batches' || item.received == null || item.received === '') continue
        row.received += Number(item.received) || 0
        if (row.receipts.length < 12) row.receipts.push({ id: item.id, received: item.received })
      }
    }
  }
  return data.companies.map(row => ({ ...row, ...totals.get(row.name) }))
}
