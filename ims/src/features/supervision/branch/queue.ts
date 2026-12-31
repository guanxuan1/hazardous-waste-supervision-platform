import type { Registration } from '../../../../../frontend/src/components/account/registrationApi'
import { applications, deadline, latest, overdue, type Application } from '../../workspace/water-tasks'
import type { Company, Row } from '../api/supervision.api'
import { displayName } from '../../shared/display'

type Intake = Registration | NonNullable<Company['registration']>

export type WaterRow = Application & {
  waterType?: string; plate?: string; driver?: string; verifiedAmount?: number; amount?: number
  collected?: number; received?: number; disposed?: number; parent?: string; code?: string
  collectType?: string; receiveType?: string; year?: string; reference?: string
  legacyPickup?: boolean; tripNo?: string; stopIndex?: number; receiveId?: string; billingAmount?: number
  evidence?: { permitted?: boolean; determined?: boolean; preflight?: string[]; proofAt?: string }
}
export type Case = {
  id: string; company: string; kind: string; title: string; status: string; date: string
  mine: boolean; late: boolean; due: string; task: string; owner: string
  record: Intake | WaterRow
}
const labels: Record<string, string> = {
  filing: '基本信息报备', closure: '企业注销', agreement: '转移合同', annual: '年度计划', pickup: '收运申请',
}
export function cases(rows: Row[], requests: Intake[]): Case[] {
  const intake = requests.map((r): Case => ({
    id: r.id, company: displayName(r.company) as string, kind: 'registration', title: r.kind, status: r.status,
    date: r.reviewedAt || r.submittedAt, mine: r.status === '审核中', late: false, due: '',
    task: r.status === '审核中' ? '入驻审核' : '', owner: '审批员', record: r,
  }))
  const water = applications(rows).map((r: WaterRow): Case => ({
    id: r.id, company: displayName(r.company) as string, kind: r.kind, title: r.legacyPickup && r.status === '已接收'
      ? (r.billing === '已确认' || r.evidence?.closed ? '历史收水联单' : '历史收水补录')
      : labels[r.kind] || r.kind,
    status: r.status, date: latest(r)?.time || r.date || '', mine: !!r.mine, late: overdue(r), due: deadline(r),
    task: r.taskLabel || '', owner: r.taskRole || '', record: r,
  }))
  // Maintain a stable order between background updates. Newly submitted cases take precedence.
  const rank = (r: Case) => r.title === '历史收水补录' ? 5 : r.mine ? (r.late ? 0 : 1) : r.late ? 2 : r.task ? 3 : 4
  return intake.concat(water).sort((a, b) => rank(a) - rank(b) || b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
}

export const filters = {
  all: { title: '全部', test: (_: Case) => true },
  mine: { title: '待我办理', test: (r: Case) => r.mine },
  pending: { title: '流转中', test: (r: Case) => !!r.task && !r.mine },
  late: { title: '已超时', test: (r: Case) => r.late },
  pickup: { title: '收运申请', test: (r: Case) => r.kind === 'pickup' },
  done: { title: '已对账', test: (r: Case) => r.kind === 'pickup' && 'billing' in r.record && r.record.billing === '已确认' },
}
export type Filter = keyof typeof filters
export function matches(r: Case, query: string) {
  const row = r.record
  const numbers = 'name' in row ? [row.batchNo, row.manifestNo, row.tripNo, row.receiveId, row.receipt, row.reference] :
    ['creditCode' in row ? row.creditCode : '']
  return [r.company, r.id, r.title, r.task, ...numbers].join(' ').toLowerCase().includes(query.trim().toLowerCase())
}
export function dateLabel(value: string) {
  return value.replace('T', ' ').slice(0, 16)
}
