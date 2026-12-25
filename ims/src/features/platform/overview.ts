import type { Batch, Row, Site } from '../supervision/api/supervision.api'

export type Reading = Site & { storage?: string; level?: number; water?: number }
export type Stage = 'received' | 'disposed'

export function atStage(rows: Batch[], stage: Stage) {
  return rows.filter((row) => row[stage] != null)
}

export function batchPeriod<T extends Row>(rows: T[], today: string, days: number) {
  if (!days) return rows
  const start = new Date(today + 'T00:00:00Z')
  start.setUTCDate(start.getUTCDate() + 1 - days)
  const from = start.toISOString().slice(0, 10)
  return rows.filter((row) => row.date >= from && row.date <= today)
}

export function breakdown(rows: Batch[], field: 'waste' | 'company') {
  const groups = new Map<string, { name: string; count: number; amount: number }>()
  for (const row of rows) {
    const name = row[field] || '未分类'
    const group = groups.get(name) ?? { name, count: 0, amount: 0 }
    group.count++
    group.amount += row.amount
    groups.set(name, group)
  }
  return [...groups.values()].sort((a, b) => (field === 'company' ? b.amount - a.amount : b.count - a.count))
}

export function countStatus(rows: Row[], status: string) {
  return rows.filter((r) => r.status === status).length
}
