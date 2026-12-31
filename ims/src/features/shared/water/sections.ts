import { businessEnd, canVisit } from '../../../router/audience'
import type { Operations } from '../../supervision/operations'

type Viewer = Parameters<typeof canVisit>[0]

export function waterKindFor(c: Operations) {
  if (c.page !== 'water' && c.page !== 'outfall') return ''
  const viewer = c.current ?? c.role
  const row = c.data.dossiers.find(item => item.id === c.pageId)
  const kinds = waterKinds(viewer)
  const key = row && 'kind' in row ? String(row.kind) :
    c.pageId || (c.page === 'outfall' ? 'pickup' : kinds[0])
  return kinds.includes(key) ? key : ''
}

const labels: Record<string, string> = {
  filing: '入驻与报备', change: '信息变更', closure: '企业注销', agreement: '转移合同', annual: '年度转移计划',
  pickup: '收运申请', manifest: '收水联单', outlet: '处理去向',
}

export function waterPath(role: Viewer, kind: string) {
  const center = businessEnd(role) === '处置企业端'
  const path = kind === 'outlet' || (kind === 'pickup' && center) ? 'outfall' : 'water'
  return path + '/' + kind
}

export function waterTitle(role: Viewer, kind: string) {
  const end = businessEnd(role)
  const name = typeof role === 'string' ? role : role.role
  if (kind === 'pickup') {
    if (name === '驾驶员') return '站点作业'
    if (end === '处置企业端') return '收运受理'
    if (end === '环境分局端') return '收运核查'
    if (end === '产业中心端') return '收运调度台账'
  }
  if (end === '环境分局端' && kind === 'filing') return '准入审核'
  if (end === '环境分局端' && kind === 'change') return '变更审核'
  if (end === '环境分局端' && kind === 'annual') return '计划审批'
  if (end === '处置企业端' && kind === 'agreement') return '合同确认'
  return labels[kind]
}

// URLs, lists and inboxes share a single set of permitted business records.
export function waterKinds(role: Viewer) {
  return Object.keys(labels).filter(key => canVisit(role, waterPath(role, key)))
}
