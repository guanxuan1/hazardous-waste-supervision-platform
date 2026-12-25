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
  filing: '基本信息', change: '信息变更', agreement: '转移合同', annual: '申报计划',
  pickup: '拉水申请', manifest: '联单查询', quality: '污染物检测报告', monthly: '储水能耗', outlet: '处理排放',
}

export function waterPath(role: Viewer, kind: string) {
  const center = businessEnd(role) === '处置企业端'
  const path = kind === 'outlet' || kind === 'quality' || (kind === 'pickup' && center) ? 'outfall' : 'water'
  return path + '/' + kind
}

export function waterTitle(role: Viewer, kind: string) {
  if (kind === 'pickup') {
    if (businessEnd(role) === '处置企业端') return '收水受理'
    if (businessEnd(role) === '环境分局端') return '收水核查'
  }
  return labels[kind]
}

// Both URL aliases and the in-page drawer use the same business-end list.
export function waterKinds(role: Viewer) {
  const center = businessEnd(role) === '处置企业端'
  const order = center ? ['pickup', 'manifest', 'agreement', 'annual', 'outlet'] : Object.keys(labels)
  return order.filter((key) => canVisit(role, waterPath(role, key)))
}
