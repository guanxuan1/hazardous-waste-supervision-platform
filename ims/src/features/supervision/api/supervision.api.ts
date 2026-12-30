import { isAccountUser, type AccountUser } from '../../../../../frontend/src/components/account/api'
import { http } from '../../../api/http/client'

export const collections = [
  'companies',
  'sites',
  'people',
  'vehicles',
  'devices',
  'wastes',
  'contracts',
  'reagents',
  'batches',
  'alerts',
  'checks',
  'messages',
  'reports',
  'interfaces',
  'models',
  'rules',
  'users',
  'logs',
  'dossiers',
] as const
export type Collection = (typeof collections)[number]
export interface Row {
  id: string
  batchNo?: string
  batchLinks?: Record<string, string[]>
  name: string
  zone: string
  date: string
  status: string
}
export type Account = AccountUser
interface UserRow extends Row {
  account: string
  role: string
}
export interface Company extends Row {
  registration?: {
    id: string
    kind: '新企业注册'
    status: '通过审核'
    company: string
    companyId: string
    zone: string
    submittedAt: string
    reviewedAt: string
  }
  archiveMissing?: string[]
  scenario?: string
  type: string
}
export interface Site extends Row {
  company: string
}
export interface BatchEvidence {
  closed: boolean
  complete: number
  validSources: number
  openCases: number
  conflict: boolean
  calibrated: boolean
  missing: string[]
  model: string
}
export interface Batch extends Row {
  canDispatch?: boolean
  evidence?: BatchEvidence
  company: string
  site: string
  plate: string
  destination: string
  waste: string
  amount: number
  handover: number | null
  received: number | null
  disposed: number | null
  manifest?: string | null
  receipt?: string | null
}
export interface Alert extends Row {
  handling?: string
  source?: string
  company: string
  type: string
  reason: string
  level: string
  batch?: string | null
  events: Array<{ time: string }>
}
export type Dataset = {
  [K in Exclude<Collection, 'users' | 'alerts' | 'companies' | 'sites' | 'batches'>]: Row[]
} & {
  users: UserRow[]
  companies: Company[]
  sites: Site[]
  batches: Batch[]
  alerts: Alert[]
}
export interface MonthlyGeneration {
  company: string
  zone: string
  period: string
  generated: number
}
export interface Snapshot {
  demoJurisdiction?: string
  dispatchPlates?: string[]
  demoPc?: boolean
  demoDriverPlate?: string
  waterGeneration?: MonthlyGeneration[]
  matrix?: import('../../workspace/ledger').Matrix[]
  asOf?: string
  current: AccountUser
  version: number
  today: string
  data: Dataset
  dispatchModel?: string
  waterOutlook?: {
    version: number
    model: string
    asOf: string
    start: string
    end: string
    rows: Array<{
      company: string
      zone: string
      days: number
      generatedWeekT: number | null
      pickupWeekT: number | null
      bookedT: number
      bookings: string[]
      periods: Array<{ period: string; report: string; generatedT: number; collectedT: number; gapT: number; used: boolean; tickets: string[] }>
      support: string
      stopReason: string
    }>
  }
  forecast: {
    version: number
    rows: Array<{ company: string; site: string; recommendation: string; basis: string }>
    backtest: Record<string, unknown>
  }
}
export interface Command {
  version: number
  account: string
  role: string
  action: string
  key: Collection
  id: string
  fields: Record<string, unknown>
}
function record(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
function matchesRow(key: Collection, item: unknown): boolean {
  if (!record(item) || !['id', 'name', 'zone', 'date', 'status'].every((k) => typeof item[k] === 'string'))
    return false
  switch (key) {
    case 'users':
      return typeof item.account === 'string' && typeof item.role === 'string'
    case 'companies':
      return typeof item.type === 'string'
    case 'sites':
      return typeof item.company === 'string'
    case 'batches':
      return (
        ['company', 'site', 'plate', 'destination', 'waste'].every((k) => typeof item[k] === 'string') &&
        Number.isFinite(item.amount) &&
        ['handover', 'received', 'disposed'].every((k) => item[k] === null || Number.isFinite(item[k])) &&
        Array.isArray(item.events) &&
        Array.isArray(item.files) &&
        (item.evidence === undefined ||
          (record(item.evidence) &&
           ['closed', 'conflict', 'calibrated'].every((k) => typeof (item.evidence as Record<string, unknown>)[k] === 'boolean') &&
           ['complete', 'validSources', 'openCases'].every((k) => Number.isSafeInteger((item.evidence as Record<string, unknown>)[k])) &&
           typeof item.evidence.model === 'string' && Array.isArray(item.evidence.missing) &&
           item.evidence.missing.every((s: unknown) => typeof s === 'string')))
      )
    case 'alerts':
      return (
        ['company', 'type', 'level', 'reason'].every((k) => typeof item[k] === 'string') &&
        Array.isArray(item.events) &&
        item.events.every((ev: unknown) => record(ev) && typeof ev.time === 'string')
      )
    default:
      return true
  }
}
export function isSnapshot(input: unknown): input is Snapshot {
  if (
    !record(input) ||
    !isAccountUser(input.current) || !input.current.id || !input.current.account ||
    (input.demoJurisdiction !== undefined && typeof input.demoJurisdiction !== 'string') ||
    !Number.isSafeInteger(input.version) ||
    (input.waterGeneration !== undefined &&
      (!Array.isArray(input.waterGeneration) ||
        !input.waterGeneration.every((r) => record(r) && typeof r.company === 'string' &&
          typeof r.zone === 'string' && typeof r.period === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.period) &&
          typeof r.generated === 'number' && Number.isFinite(r.generated) && r.generated >= 0))) ||
    (input.waterOutlook !== undefined &&
     (!record(input.waterOutlook) || input.waterOutlook.version !== input.version ||
      input.waterOutlook.asOf !== input.today || !Array.isArray(input.waterOutlook.rows) ||
      !input.waterOutlook.rows.every((r) => record(r) && typeof r.company === 'string' &&
        Array.isArray(r.periods) && Array.isArray(r.bookings) && Number.isFinite(r.bookedT) &&
        ['pickupWeekT', 'generatedWeekT'].every((k) => r[k] === null || Number.isFinite(r[k]))))) ||
    !record(input.forecast) ||
    input.forecast.version !== input.version ||
    !Array.isArray(input.forecast.rows) ||
    !input.forecast.rows.every(
      (r) =>
        record(r) &&
        ['company', 'site', 'siteId', 'recommendation', 'basis'].every((k) => typeof r[k] === 'string') &&
        ['history', 'samples', 'peers', 'pending'].every((k) => Array.isArray(r[k])),
    ) ||
    !record(input.forecast.backtest) ||
    typeof input.today !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.today)
  )
    return false
  const data = input.data
  return (
    record(data) &&
    collections.every((key) => {
      const items = data[key]
      return Array.isArray(items) && items.every((it: unknown) => matchesRow(key, it))
    })
  )
}
export function fetchSnapshot(signal: AbortSignal) {
  return http.get('/state', isSnapshot, { signal, params: { d1: true } })
}
export function submitCommand(command: Command) {
  return http.post('/action', command, isSnapshot, { params: { d1: true } })
}
