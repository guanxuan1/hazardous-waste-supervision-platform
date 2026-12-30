import type { Registration } from '../../../../frontend/src/components/account/registrationApi'
import { canVisit } from '../../router/audience'
import { openWaterHub } from '../shared/water/hub'
import { waterKinds, waterTitle } from '../shared/water/sections'
import type { Operations } from '../supervision/operations'
import { actionPath, applications, deadline, latest, overdue, pendingTask } from './water-tasks'

export type WorkItem = {
  id: string
  group: '入驻核验' | '零散废水' | '核查工单'
  title: string
  company: string
  updated: string
  status: string
  next: string
  warning?: string
  legacyPickup?: boolean
  reference?: string
  open: () => void
}

// Never assign work solely from an organisation name. The snapshot scopes the original records.
export function workQueue(c: Operations, registrations: Registration[]) {
  const rows: WorkItem[] = []
  const actor = c.current ?? c.role
  const monitor = !c.current || c.role === '运维员'
  if (c.current && c.can('审批员')) {
    for (const r of registrations) {
      rows.push({
        group: '入驻核验', id: r.id, title: r.kind, company: r.company,
        updated: r.submittedAt, status: r.status, next: '核验申请',
        open: () => openWaterHub('registration', r.id),
      })
    }
  }

  const kinds = waterKinds(actor)
  const records = applications(c.data.dossiers)
  for (const r of records) {
    if (!kinds.includes(r.kind) || !pendingTask(r) || (!monitor && !r.mine)) continue
    const target = actionPath(r, c.role)
    const evidence = !monitor && target.startsWith('governance/') && canVisit(actor, target)
    rows.push({
      group: '零散废水', id: r.id, title: waterTitle(actor, r.kind), company: r.company,
      legacyPickup: r.legacyPickup, reference: r.tripNo,
      updated: latest(r)?.time || r.date, status: r.billing || r.status,
      next: monitor && !r.mine ? '查看原单' : r.taskLabel || '办理',
      warning: overdue(r) ? '已超时 · ' + deadline(r) : r.status === '退回修改' ? '待补正' : '',
      open: () => openWaterHub(evidence ? 'evidence' : r.kind, r.id),
    })
  }

  const review = canVisit(actor, 'review')
  const sources = new Map(records.filter(r => r.canManageTransport).map(r => [r.id,r]))
  for (const a of c.data.alerts ?? []) {
    const source = a.source && sources.get(a.source)
    if (source && ((a.handling === '产业中心' && a.status === '待核查') ||
       (a.status === '已办结' && source.handoverAlert === a.id && source.handoverReview === '待中心办结'))) {
      rows.push({
        group: '核查工单', id: a.id, title: a.type, company: a.company, reference: a.source,
        status: '待中心办结', updated: a.events.at(-1)?.time || a.date, next: '核实异常',
        open: () => c.alert(a),
      })
    } else if (review && a.handling !== '产业中心') {
      const reviewing = a.status === '复核中'
      if (a.status === '已办结' || !(monitor || c.can(reviewing ? '复核员' : '核查员'))) continue
      rows.push({
        group: '核查工单', id: a.id, title: a.type, company: a.company,
        status: a.status, warning: a.level === '高风险' ? a.level : '',
        updated: a.events.at(-1)?.time || a.date, next: monitor ? '查看工单' : reviewing ? '复核归档' : '提交核查',
        open: () => c.alert(a),
      })
    }
  }

  return rows.sort((a, b) => Number(!!a.legacyPickup) - Number(!!b.legacyPickup) || Number(!!b.warning) - Number(!!a.warning) ||
    b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id))
}
