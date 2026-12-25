import type { Registration } from '../../../../frontend/src/components/account/registrationApi'
import { canVisit } from '../../router/audience'
import { driverNext } from '../logistics/actions/driver.js'
import { isAwaitingReceipt } from '../logistics/domain/stages.js'
import { openWaterHub } from '../shared/water/hub'
import { waterKinds, waterTitle } from '../shared/water/sections'
import type { Operations } from '../supervision/operations'
import { billable, entries, type Entry } from './ledger'
import { actionPath, applications, deadline, latest, overdue, pendingTask } from './water-tasks'

export type WorkItem = {
  id: string
  group: '入驻核验' | '零散废水' | '危废批次' | '核查工单' | '准入核查' | '现场补证' | '证据闭环' | '运营对账'
  title: string
  company: string
  updated: string
  status: string
  next: string
  warning?: string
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
  for (const r of applications(c.data.dossiers)) {
    if (!kinds.includes(r.kind) || !pendingTask(r) || (!monitor && !r.mine)) continue
    const target = actionPath(r, c.role)
    const evidence = !monitor && target.startsWith('governance/') && canVisit(actor, target)
    rows.push({
      group: '零散废水', id: r.id, title: waterTitle(actor, r.kind), company: r.company,
      updated: latest(r)?.time || r.date, status: r.billing || r.status,
      next: monitor ? '查看原单' : r.taskLabel || '办理',
      warning: overdue(r) ? '已超时 · ' + deadline(r) : r.status === '退回修改' ? '待补正' : '',
      open: () => openWaterHub(evidence ? 'evidence' : r.kind, r.id),
    })
  }

  if (canVisit(actor, 'review')) {
    for (const a of c.data.alerts) {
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

  const ledger = new Map(entries(c.data).filter(e => !e.kind).map(e => [e.id, e]))
  for (const b of c.data.batches) {
    const entry = ledger.get(b.id)
    const record = 'governance/' + b.id
    const task = (next: string, open = () => c.detail(b.id), group: WorkItem['group'] = '危废批次') =>
      rows.push({ id: b.id, group, title: b.waste, company: b.company, status: b.status, updated: b.date, next, open })
    const proof = (next: string, group: WorkItem['group'] = '准入核查') => {
      if (canVisit(actor, record)) task(next, () => c.go(record), group)
    }
    if (monitor) {
      if (entry && (!entry.evidence.determined || (b.destination && !entry.evidence.permitted))) proof('查看准入')
      else if (entry && b.disposed != null && !billable(entry)) proof('查看缺项', '证据闭环')
      continue
    }
    if (entry && c.can('审批员') && b.status !== '已退回' && !entry.evidence.determined) proof('核查定性')
    else if (entry && c.can('审批员') && b.destination && !entry.evidence.permitted) proof('核验资质')
    else if (b.status === '待审批' && c.can('审批员')) task('审核申报')
    else if (b.status === '已退回' && c.can('企业经办人')) task('重新申报')
    else if (b.status === '已批准' && c.can('企业经办人', '调度员')) task('预约收运')
    else if (b.status === '待派车' && c.can('调度员')) {
      if (entry?.evidence.preflight?.length) proof('核对缺项')
      else task('安排车辆')
    } else if (b.status === '在途' && c.can('处置员') && isAwaitingReceipt(b)) task('到厂签收')
    else if (b.status === '已签收' && c.can('处置员')) task('登记处置')
    else if (c.can('驾驶员') && ['已派车', '在途'].includes(b.status)) {
      const node = driverNext(b)
      const route = 'cockpit/screen?view=' + (node === '现场交接' ? 'handover' : 'driver') + '&id=' + encodeURIComponent(b.id)
      if (['接单','到达','现场交接','离开'].includes(node) && canVisit(actor, route)) task(node, () => c.go(route))
    } else if (entry) {
      const step = closureStep(c, entry)
      if (step) proof(...step)
    }
  }

  return rows.sort((a, b) => Number(!!b.warning) - Number(!!a.warning) ||
    b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id))
}

function closureStep(c: Operations, row: Entry): [string, WorkItem['group']] | undefined {
  if (row.handover != null && !row.evidence.photo && c.can('驾驶员', '企业经办人', '处置员')) return ['上传现场影像', '现场补证']
  if (row.receipt && !row.evidence.proofAt && c.can('处置员')) return ['回传处置凭证', '证据闭环']
  if (!billable(row) || row.billing === '已确认' || !canVisit(c.current ?? c.role, 'governance/bills')) return
  if (row.billing === '待企业确认') return c.can('企业经办人') ? ['确认对账', '运营对账'] : undefined
  if (c.can('处置员')) return ['发起对账', '运营对账']
}
