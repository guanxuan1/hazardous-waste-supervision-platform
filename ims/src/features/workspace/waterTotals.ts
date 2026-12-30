import type { Entry } from './ledger'

export const tripKey = (r: Entry) => r.tripNo || r.receiveId || r.id
export const manifestKey = (r: Entry) => r.manifestNo || r.id
const processingKey = (r: Entry) => r.receiveId || r.tripNo || r.id

function unique(rows: Entry[], key: (row: Entry) => string) {
  const seen = new Set<string>()
  return rows.filter(row => {
    const id = key(row)
    if (!id) return true
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export function manifests(rows: Entry[]) {
  return unique(rows, manifestKey)
}

// A plate may run several trips. Older single-stop records lack both a trip and a receiving ID.
export function groupTrips(rows: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const row of manifests(rows)) {
    const id = tripKey(row)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(row)
  }
  return Array.from(groups, ([id, stops]) => {
    stops.sort((a,b) => (a.stopIndex ?? 0) - (b.stopIndex ?? 0))
    return { id, stops, record: stops.find(r => r.received != null) ?? stops[0] }
  })
}

type Measure = 'collected' | 'received' | 'disposed' | 'billingAmount'
export function quantity(r: Entry, key: Measure) {
  // Billing is per site. A previous estimate or truck weigh-in cannot override a site measurement.
  return key === 'billingAmount' ? r.collected : r[key]
}
export function tonnes(rows: Entry[], key: Measure) {
  return rows.reduce((kg,r) => kg + Math.round((quantity(r,key) ?? 0)*1000),0)/1000
}
export function variance(r: Entry) {
  return r.amount == null || r.collected == null ? null :
    (Math.round(r.collected * 1000) - Math.round(r.amount * 1000)) / 1000
}
export const confirmationDate = (r: Entry) =>
  r.billHistory?.slice().reverse().find(event => event.state === '已确认')?.time ?? r.billHistory?.at(-1)?.time

// Match individual stops first. A truck-level match includes the full receiving or processing record.
export function waterTotals(rows: Entry[], month: string, query = '') {
  const period = (day?: string) => !month || !!day?.startsWith(month)
  const term = query.trim().toLowerCase()
  const tickets = manifests(rows)
  const matches = !term ? tickets : tickets.filter(r => [
    r.id, r.manifestNo, r.tripNo, r.plate, r.receiveId, r.receipt, r.company, r.destination, r.station, r.waterType,
  ].join(' ').toLowerCase().includes(term))
  const matchedTrips = new Set(matches.map(tripKey))
  const matchedReceipts = new Set(matches.map(processingKey))
  const stops = matches.filter(r => r.collected != null && period(r.collectDay))
  const received = unique(tickets.filter(r => r.received != null && matchedTrips.has(tripKey(r))), tripKey)
    .filter(r => period(r.receiveDay))
  // Actual processing and issuance are separate events. Additional evidence need not arrive in the same month.
  const processed = unique(tickets.filter(r => r.disposed != null && matchedReceipts.has(processingKey(r))), processingKey)
    .filter(r => period(r.disposeDay || r.disposedAt))
  const billed = matches.filter(r => r.billing === '已确认' && period(confirmationDate(r)))
  const issued = matches.filter(r => !!r.receipt && period(r.receiptAt || r.evidence?.proofAt))
  const confirmed = issued.filter(r => r.billing === '已确认').length
  const rate = issued.length ? Math.round(confirmed * 1000 / issued.length) / 10 : null
  return {stops,received,processed,billed,issued,confirmed,rate}
}
