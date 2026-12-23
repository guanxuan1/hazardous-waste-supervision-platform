import type { Dataset, Row, Batch } from '../supervision/api/supervision.api'
import type { Scope } from '../supervision/stores/workspace'

export const dateAt = (date: string, offset: number) =>
  new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10)
export const inZone = (row: Row, zone: string) => !zone || row.zone === zone
export function during(scope: Scope) {
  const start = dateAt(scope.date, 1 - scope.span)
  return (r: Row) => inZone(r, scope.zone) && r.date >= start && r.date <= scope.date
}
export type Weight = 'amount' | 'handover' | 'received' | 'disposed'
export const total = (rows: Batch[], key: Weight) => rows.reduce((sum, b) => sum + (b[key] ?? 0), 0)
export function summary(data: Dataset, scope: Scope) {
  const selected = during(scope)
  const companies = data.companies.filter(
    (c) => inZone(c, scope.zone) && c.date <= scope.date && c.status === '正常',
  )
  const batches = data.batches.filter((b) => selected(b) && b.status !== '已退回')
  const alerts = data.alerts.filter((a) => selected(a) && a.status === '待核查')
  const values = [
    companies.length,
    total(batches, 'amount'),
    total(batches, 'handover'),
    total(batches, 'disposed'),
    alerts.length,
  ]
  return { companies, batches, alerts, values }
}
function period(data: Dataset, scope: Scope) {
  const selected = during(scope)
  const batches = data.batches.filter((b) => selected(b) && b.status !== '已退回')
  const risks = data.alerts.filter(selected)
  function group(name: string, dim: 'date' | 'company') {
    const list = batches.filter((b) => b[dim] === name),
      issues = risks.filter((a) => a[dim] === name)
    return {
      name,
      list,
      issues,
      amount: total(list, 'amount'),
      handover: total(list, 'handover'),
      received: total(list, 'received'),
      disposed: total(list, 'disposed'),
      alerts: issues.length,
      closed: issues.filter((a) => a.status === '已办结').length,
    }
  }
  const start = dateAt(scope.date, 1 - scope.span)
  const history = Array.from({ length: scope.span }, (_, i) => group(dateAt(start, i), 'date'))
  return { start, history, batches, risks, group }
}

export function report(data: Dataset, scope: Scope, metric: Weight | 'alerts') {
  const { start, history, batches, risks, group } = period(data, scope)
  // Compare the same number of calendar days in the same zone, immediately before this range.
  const previous = period(data, { ...scope, date: dateAt(start, -1) }).history
  const companies = Array.from(new Set([...batches, ...risks].map((row) => row.company)))
  const ranking = companies.map((name) => group(name, 'company')).sort((a, b) => b[metric] - a[metric])
  return { start, history, previous, ranking }
}
export type ReportItem = ReturnType<typeof report>['history'][number]

export function recorded(rows: Batch[], field: Weight) {
  return rows.filter((batch) => batch[field] != null)
}

// A missing handover, receipt or disposal measurement is different from a measured zero.
export function reading(day: ReportItem, field: Weight | 'alerts') {
  if (field !== 'alerts' && field !== 'amount' && day.list.length && !day.list.some((b) => b[field] != null))
    return null
  return day[field]
}
