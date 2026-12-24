import { stages } from '../../logistics/domain/stages.js'
import { isAwaitingHandover, isAwaitingReceipt, taskDeadline } from './taskTiming.js'

export const taskSections = ['需求与预约', '派车与执行', '计量与签收']
export const taskStages = [...stages, '运输中', '待交接', '待签收', '证据已闭环', '处置未闭环', '凭证待回传', '计量冲突']

export function taskInStage(row, stage) {
  switch (stage) {
    case '':
      return true
    case '需求与预约':
    case '待审核':
    case '待预约':
      return row.status === '已批准'
    case '派车与执行':
      return ['待派车', '已派车', '在途'].includes(row.status)
    case '计量与签收':
      return ['已派车', '在途', '已签收', '已处置'].includes(row.status)
    case '运输中':
      return ['已派车', '在途'].includes(row.status)
    case '待交接':
      return isAwaitingHandover(row)
    case '待签收':
      return isAwaitingReceipt(row)
    case '已完成':
      return row.status === '已处置'
    case '证据已闭环':
      return row.status === '已处置' && row.evidence?.closed === true
    case '处置未闭环':
      return row.status === '已处置' && row.evidence?.closed === false
    case '凭证待回传':
      return row.status === '已处置' && row.evidence?.missing?.includes('凭证回传') === true
    case '计量冲突':
      return row.evidence?.conflict === true
    case '异常':
      return row.exception
    default:
      return row.status === stage
  }
}

export function sectionOf(stage) {
  if (taskSections.includes(stage)) return stage
  if (['已批准', '待预约', '待审核'].includes(stage)) return taskSections[0]
  if (['待派车', '已派车', '运输中', '在途'].includes(stage)) return taskSections[1]
  if (['待交接', '待签收', '已签收', '已处置', '已完成'].includes(stage)) return taskSections[2]
  return ''
}

export function nextAction(row) {
  if (row.exception) return '查看异常并处理'
  if (row.tripWait) return row.tripWait
  if (isAwaitingReceipt(row)) return '现场计量与签收'
  return {
    已批准: '审核任务',
    待派车: '匹配车辆',
    已派车: '查看运输任务',
    在途: '跟踪运输',
    已签收: '查看签收回单',
    已处置: '查看任务档案',
  }[row.status]
}

export function taskEta(row, trip = row.plannedRoute?.trip ?? row.dispatchDecision?.trip) {
  if (!trip?.order || (row.plate && trip.plate !== row.plate)) return row.eta || ''
  return trip.eta?.[trip.order.indexOf(row.id)] || row.eta || ''
}

const businessActions = new Set([
  '收运预约',
  '调整预约',
  '更新拼车顺序',
  '派车',
  '改派',
  '司机接单',
  '司机到达',
  '现场交接',
  '司机离开',
  '末端签收',
  '更正签收',
  '完成处置',
])
const timestamp = (event) => Date.parse(event?.time?.replace(' ', 'T'))

// Only real booking and receipt events form a duration sample. Corrections,
// planned slots, ETA and the later disposal date must not change this duration.
export function taskRecords(jobs, issues, today, now = new Date()) {
  return jobs.map((row) => {
    const alerts = issues.filter((a) => a.batch === row.id || a.source === row.id)
    const booked = row.events.find((e) => e.action === '收运预约')
    const signed = row.events.find((e) => e.action === '末端签收')
    const hours = (timestamp(signed) - timestamp(booked)) / 3600000
    const deadline = taskDeadline(row, today, now)
    const flags = alerts.map((a) => a.type)
    if (row.offline) flags.push('车辆离线')
    return {
      ...row,
      alerts,
      deadline,
      exception: !!flags.length,
      warning: flags.join('、') || (deadline.rank < 2 ? deadline.label : row.status === '已处置' && row.evidence?.closed === false ? evidenceLabel(row) : ''),
      processed: row.events.some(
        (e) => businessActions.has(e.action) && (e.businessDay || e.time.slice(0, 10)) === today,
      ),
      duration: hours >= 0 ? hours : null,
    }
  })
}

export const statistics = {
  超时任务: (row) => row.deadline.rank === 0,
  待处理异常: (row) => row.exception,
  今日已处理: (row) => row.processed,
  平均办理时长: (row) => row.duration != null,
}

export function taskMatches(row, { company, time, query = '' }, today) {
  if (company && row.company !== company) return false
  if (time === '今日预约' && !row.slot.startsWith(today)) return false
  if (time === '今日申报' && row.date !== today) return false
  if (time === '本月申报' && !row.date.startsWith(today.slice(0, 7))) return false
  if (time === '近7日申报' || time === '近14日申报') {
    const days = (Date.parse(today) - Date.parse(row.date)) / 86400000
    if (!(days >= 0 && days < (time === '近7日申报' ? 7 : 14))) return false
  }
  if (time === '近7日预约') {
    const days = (Date.parse(today) - Date.parse(row.slot.slice(0, 10))) / 86400000
    if (!(days >= 0 && days < 7)) return false
  }
  const text = query.trim().toLowerCase()
  return (
    !text ||
    [row.id, row.tripId, row.company, row.waste, row.code, row.plate, row.driver, row.manifest, row.receipt].some(
      (field) => field?.toLowerCase().includes(text),
    )
  )
}

const transitions = {
  产废申报: '待审批',
  重新申报: '待审批',
  审批退回: '已退回',
  审批通过: '已批准',
  收运预约: '待派车',
  派车: '已派车',
  现场交接: '在途',
  末端签收: '已签收',
  更正签收: '已签收',
  完成处置: '已处置',
}

// Legacy samples have events but no status snapshots. Never fill their exception
// flags from current alerts, which may have been created or closed much later.
export function auditTrail(row) {
  let previous = ''
  return row.events
    .map((event) => {
      const before = event.beforeStatus ?? previous
      const after = event.afterStatus ?? transitions[event.action] ?? before
      previous = after
      return { ...event, before, after, inferred: event.afterStatus == null }
    })
    .reverse()
}

export function evidenceLabel({ evidence, status }) {
  if (!evidence) return '暂未校验'
  if (evidence.closed) return '证据已闭环'
  if (evidence.conflict) return '计量冲突'
  if (evidence.openCases) return '异常待办结'
  return status === '已处置' ? '证据待补齐' : '采集中'
}

export function exportTable(records) {
  const columns = [
    ['批次编号', 'id'],
    ['企业', 'company'],
    ['申报量（吨）', 'amount'],
    ['当前状态', 'status'],
    ['下一步', nextAction],
    ['预约时段', 'slot'],
    ['接收单位', 'destination'],
    ['异常与时限', 'warning'],
    ['废物类别', 'waste'],
    ['废物代码', 'code'],
    ['园区', 'zone'],
    ['产废点', 'site'],
    ['申报日', 'date'],
    ['车牌', 'plate'],
    ['运输车次', 'tripId'],
    ['驾驶员', 'driver'],
    ['预计到达', (row) => taskEta(row)],
    ['交接量（吨）', 'handover'],
    ['交接计量来源', 'handoverSource'],
    ['接收量（吨）', 'received'],
    ['签收计量来源', 'receiveSource'],
    ['转移联单', 'manifest'],
    ['回执', 'receipt'],
    ['证据状态', (r) => evidenceLabel(r)],
    ['有效来源数', (r) => r.evidence?.validSources],
    ['未结工单数', (r) => r.evidence?.openCases],
    ['未完成节点与冲突', (r) => r.evidence?.missing?.join('、')],
    ['校验版本', (r) => r.evidence?.model],
    ['最近操作时间', (row) => row.events.at(-1)?.time],
    ['预约至签收（小时）', (row) => row.duration?.toFixed(2)],
  ]
  return [
    columns.map(([title]) => title),
    ...records.map((row) => columns.map(([, key]) => (typeof key === 'function' ? key(row) : row[key]))),
  ]
}
