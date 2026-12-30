type Scope = { demoJurisdiction?: string }

// Only project list and report rows. Access checks, chain matching and archive writes use the original records.
export function jurisdictionRows<T extends { zone: string }>(
  { demoJurisdiction }: Scope, rows: T[],
): T[] {
  return demoJurisdiction ? rows.map(row => ({ ...row, zone: demoJurisdiction })) : rows
}

type WaterRecord = {
  zone: string
  recipient?: string
  filingOffice?: string
  events?: { role: string; organization?: string }[]
}

export function waterRecord<T extends WaterRecord>({ demoJurisdiction }: Scope, record: T): T {
  if (!demoJurisdiction) return record
  const office = demoJurisdiction + '环境局'
  const view = { ...record, zone: demoJurisdiction }
  if (record.recipient === record.zone + '分局') view.recipient = office
  if (record.filingOffice?.endsWith('分局')) view.filingOffice = office
  if (record.events) view.events = record.events.map(event =>
    ['审批员', '核查员', '复核员'].includes(event.role) &&
    (event.organization === '园区监管中心' || event.organization === record.zone + '分局')
      ? { ...event, organization: office } : event)
  return view
}
