import { stageRows } from '../../logistics/domain/stages.js'

export function facilityFor({ data, pageId }) {
  return data.companies.find((r) => r.id === pageId && r.type === '处置单位')
}

export function disposalLedger(c) {
  const { data, pageId } = c
  const facility = facilityFor(c)
  const batches = facility ? data.batches.filter((r) => r.destination === facility.name) : data.batches
  const seen = stageRows(batches, ['已签收', '已处置'], pageId)
  const done = seen.filter((batch) => batch.status === '已处置')
  const stock = seen.filter((batch) => batch.status === '已签收')
  const arrived = stageRows(batches, ['在途', '已签收', '已处置'], pageId)
  return { seen, done, stock, arrived }
}

export function groupByFacility(rows, quantity) {
  const groups = new Map()
  for (const row of rows) {
    const name = row.destination
    if (!groups.has(name)) groups.set(name, { name, total: 0, batches: [] })
    const group = groups.get(name)
    group.total += quantity(row)
    group.batches.push(row)
  }
  return [...groups.values()].sort((a, b) => b.total - a.total)
}
