import { dateAt, during, inZone } from './metrics'
import { due, entries, measure, pending, stamp, title, type Detail, type Entry } from '../workspace/ledger'
import type { Dataset } from '../supervision/api/supervision.api'
import type { Scope } from '../supervision/stores/workspace'

export const names = ['archive', 'meter', 'manifest', 'proof', 'review', 'dispatch', 'rule'] as const
export type Key = (typeof names)[number]
export type Metric = ReturnType<typeof measure>[number] & {
  key: Key | 'orders'
  excluded: Detail[]
  count: number
  delta: string
}
export type Trial = ReturnType<typeof trialReport>
export const palette = ['#52e6cf', '#52c5ff', '#ab9bff', '#ffb675', '#ff9289', '#69caff']
export const stages: [string, (r: Entry) => boolean][] = [
  ['车辆已登记', (r) => !!r.plate],
  ['交接 / 收水', (r) => r.handover != null || r.collected != null],
  ['末端接收', (r) => r.received != null],
  ['联单确认', (r) => r.evidence.manifestReady === true],
  ['完成处置', (r) => r.disposed != null],
  ['凭证回传', (r) => !!r.evidence.proofAt],
]

export function orderList(items: Entry[], name = '全部订单'): Metric {
  return {
    key: 'orders',
    name,
    value: items.length + ' 单',
    count: items.length,
    base: '',
    delta: '',
    excluded: [],
    formula:
      '按申报或拉水申请登记日归集，排除草稿和已退回记录。各环节分别核对当前记录，同一订单可出现在多个环节。',
    rows: items.map((r) => ({
      id: r.id,
      ok: true,
      ref: 'governance/' + r.id,
      label: r.company + ' · ' + title(r),
      result: r.status,
    })),
  }
}

function supplemental(key: Key, items: Entry[], rows: Detail[], asOf: string) {
  const included = new Set(rows.map((r) => r.id))
  const extra: Detail[] = []
  for (const r of items) {
    if (included.has(r.id)) continue
    let result = ''
    if (key === 'proof' && r.disposed != null) {
      result = !Number.isFinite(due(r))
        ? '处置时间或时限待核'
        : !Number.isFinite(stamp(asOf))
          ? '缺快照时间'
          : '未到期'
    }
    if (key === 'dispatch') {
      result = pending(r)
        ? r.readyAt
          ? '待派车 / 受理'
          : '待准入核查'
        : r.plate || r.assignedAt || r.received != null
          ? '计时时间待核'
          : '未进入派车'
    }
    if (key === 'rule') result = '无有效校验记录'
    if (result)
      extra.push({
        id: r.id,
        label: r.company + ' · ' + title(r),
        ok: false,
        result,
        ref: 'governance/' + r.id,
      })
  }
  return extra
}

function compare(key: Key, value: string, before: string) {
  if (key === 'archive') return '当前在册'
  const diff = parseFloat(value) - parseFloat(before)
  if (!Number.isFinite(diff)) return '暂无对比'
  if (Math.abs(diff) < 0.05) return '与上期持平'
  return '较上期 ' + (diff > 0 ? '+' : '') + diff.toFixed(1) + (key === 'dispatch' ? ' 分' : ' 个百分点')
}

export function trialReport(data: Dataset, scope: Scope, company: string, asOf: string) {
  const companies = data.companies.filter((c) => inZone(c, scope.zone) && (!company || c.name === company))
  const matches = (r: { company: string }) => !company || r.company === company
  const records = entries(data).filter(
    (r) => matches(r) && !['已退回', '退回修改', '草稿'].includes(r.status),
  )
  function period(range: Scope) {
    const inside = during(range)
    const items = records.filter(inside)
    const alerts = data.alerts.filter((a) => matches(a) && inside(a))
    // Archive completeness describes the current register. There are no historical field snapshots.
    const metrics = measure({ ...data, companies, alerts }, items, asOf)
    return { items, alerts, metrics }
  }
  const { items, alerts, metrics } = period(scope)
  const previous = period({ ...scope, date: dateAt(scope.date, -scope.span) })
  function card(periodData: ReturnType<typeof period>, i: number, prior?: string): Metric {
    const { items, metrics } = periodData
    const metric = metrics[i]
    const key = names[i]
    const excluded = supplemental(key, items, metric.rows, asOf)
    return {
      ...metric,
      key,
      excluded,
      count: metric.rows.filter((r) => r.ok).length,
      delta: compare(key, metric.value, prior ?? ''),
      formula: key === 'review' ? '本期登记工单中已复核办结的占比，未设置办结时限。' : metric.formula,
    }
  }
  const cards = metrics.map((_, i) => card({ items, alerts, metrics }, i, previous.metrics[i].value))
  const daily = Array.from({ length: scope.span }, (_, i) => {
    const date = dateAt(scope.date, i + 1 - scope.span)
    const day = period({ ...scope, date, span: 1 })
    return { date, items: day.items, metric: (i: number) => card(day, i) }
  })
  return { items, alerts, cards, daily, companies, asOf }
}

export const needsAttention = (metric: Metric, r: Detail) => (metric.key === 'rule' ? r.ok : !r.ok)
export function proofInfo(r: Entry, asOf: string) {
  if (!Number.isFinite(due(r))) return ''
  const date = new Date(due(r)).toISOString().slice(0, 16).replace('T', ' ')
  const mins = Math.ceil((stamp(r.evidence.proofAt || asOf) - due(r)) / 60000)
  return '截止 ' + date + (mins > 0 ? ' · 超时 ' + mins + ' 分钟' : '')
}
