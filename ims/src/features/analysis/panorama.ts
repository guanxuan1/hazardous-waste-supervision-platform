import type { Batch, MonthlyGeneration } from '../supervision/api/supervision.api'
import { total, type Weight } from './metrics'

export const palette = ['#44efdf', '#ff986b', '#63acff', '#b99bff', '#f6d075', '#eb8fc9', '#b3ed87']

export function waterRanking(reports: MonthlyGeneration[], date: string, zone: string) {
  const month = date.slice(0, 7)
  const scoped = reports.filter((r) => !zone || r.zone === zone)
  const rows = scoped
    .filter((r) => r.period === month)
    .sort((a, b) => b.generated - a.generated || a.company.localeCompare(b.company, 'zh-CN'))
    .map((row, i) => ({ ...row, rank: i + 1 }))
  const previous = scoped.reduce((last, r) => (r.period < month && r.period > last ? r.period : last), '')
  const [year, number] = previous.split('-').map(Number)
  const cutoff = previous && new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
  return { month, rows, cutoff, peak: rows[0]?.generated || 0 }
}

export function splitRows(rows: Batch[], dimension: 'waste' | 'zone' | 'destination', field: Weight) {
  const groups = new Map<string, Batch[]>()
  for (const row of rows) {
    const name = row[dimension] || (dimension === 'destination' ? '未指定' : '未登记')
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(row)
  }
  return [...groups]
    .map(([name, list]) => ({ name, list, weight: total(list, field) }))
    .sort((a, b) => b.weight - a.weight)
}

// Use one mass scale for both banks. Unassigned batches remain visible on the right.
export function flowLayout(rows: Batch[], field: Weight) {
  const sources = splitRows(rows, 'zone', field)
  const targets = splitRows(rows, 'destination', field)
  const height = 180
  // Centre each bundle on its label. Keep the same width per tonne on both sides.
  const count = Math.max(4, sources.length, targets.length)
  const peak = Math.max(sources[0]?.weight || 0, targets[0]?.weight || 0) || 1
  const scale = (height * 0.84) / (count * peak)
  function bank(groups: typeof sources) {
    return groups.map((group, index) => {
      const size = scale * group.weight
      const center = (height * (index + 0.5)) / groups.length
      const y = center - size / 2
      return { ...group, center, y, size, offset: y }
    })
  }
  const left = bank(sources),
    right = bank(targets)
  const links = left.flatMap((source, index) =>
    right.flatMap((target) => {
      const list = source.list.filter((b) => (b.destination || '未指定') === target.name)
      const weight = total(list, field)
      if (!weight) return []
      const size = weight * scale
      const link = {
        name: source.name + ' → ' + target.name,
        source,
        target,
        list,
        weight,
        size,
        from: source.offset,
        to: target.offset,
        color: palette[index % palette.length],
      }
      source.offset += size
      target.offset += size
      return [link]
    }),
  )
  return { left, right, links }
}
