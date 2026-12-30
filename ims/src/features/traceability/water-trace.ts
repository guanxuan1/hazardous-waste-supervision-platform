import type { Dataset } from '../supervision/api/supervision.api'
import { isManifest } from '../shared/water/records.js'
import { waterRecord } from '../shared/jurisdiction'
import type { Order } from './trace-stages'

export type WaterTrace = Order & {
  kind: 'pickup'
  waterType?: string
  manifestNo?: string
  station?: string
  workDay?: string
  workSlot?: string
  pickupStage?: string
  tripNo?: string
  stopIndex?: number
  verifiedAmount?: number
  verifiedSource?: string
  collected?: number
  differenceReason?: string
  handoverDecision?: string
  handoverAlert?: string
  receiveId?: string
  disposeDay?: string
  discharge?: string
  destinationAfter?: string
  billing?: string
  billingAmount?: number
  files?: { id: string; purpose: string; name: string }[]
  driverView?: boolean
}

export function variance(row: WaterTrace) {
  const actual = row.handover ?? row.verifiedAmount
  return actual == null || row.amount == null ? null :
    (Math.round(actual * 1000) - Math.round(row.amount * 1000)) / 1000
}

// Use the scoped D-1 response exclusively, including visible cases and filtered attachments.
export function traceOrders(data: Dataset, role: string, demoJurisdiction?: string): WaterTrace[] {
  return data.dossiers.filter(isManifest).map(raw => {
    const row = waterRecord({ demoJurisdiction }, raw as WaterTrace)
    const cases = data.alerts.filter(a => a.source === row.id)
    return {
      ...row,
      site: row.station || row.waterType || '',
      waste: row.waterType || '未登记类别',
      manifest: row.manifestNo || row.id,
      handover: row.collected ?? null,
      received: row.received ?? null,
      disposed: row.disposed ?? null,
      driverView: role === '驾驶员',
      trust: undefined,
      batchLinks: { ...row.batchLinks, 异常工单: cases.map(a => a.id) },
    }
  })
}

export function references(r: WaterTrace) {
  return [r.id, r.manifest, r.batchNo, r.tripNo, r.receiveId, r.receipt, r.handoverAlert,
    ...Object.values(r.batchLinks ?? {}).flat()].filter((s): s is string => Boolean(s))
}

export function matches(r: WaterTrace, query: string) {
  return !query || [...references(r), r.company, r.site, r.plate, r.driver, r.destination, r.waste]
    .some(value => value?.toLowerCase().includes(query.toLowerCase()))
}

// Never infer a shared trip from a plate or date. Old stand-alone records may only have a receive ID.
export function sameTrip(rows: WaterTrace[], order: WaterTrace) {
  return rows.filter(r => order.tripNo ? order.tripNo === r.tripNo :
    order.receiveId ? order.receiveId === r.receiveId : order.id === r.id)
    .sort((a, b) => (a.stopIndex ?? 0) - (b.stopIndex ?? 0))
}
