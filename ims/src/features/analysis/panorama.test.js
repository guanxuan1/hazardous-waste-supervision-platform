import { expect, test } from 'vitest'
import { flowLayout, splitRows } from './panorama'
import { recorded, report, summary } from './metrics'

const batches = [
  { zone: '东', destination: 'A', waste: '废液', amount: 6, received: 5 },
  { zone: '东', destination: 'B', waste: '废液', amount: 3, received: 0 },
  { zone: '西', destination: 'A', waste: '废油', amount: 4, received: 4 },
  { zone: '西', destination: '', waste: '废油', amount: 1, received: null },
].map((b, i) => ({ ...b, id: String(i), date: '2026-12-17' }))

test('the same batch mass is represented at both ends, including unassigned destinations', () => {
  const { left, right, links } = flowLayout(batches, 'amount')
  expect(left.map((n) => n.weight)).toEqual([9, 5])
  expect(right.map((n) => [n.name, n.weight])).toEqual([
    ['A', 10],
    ['B', 3],
    ['未指定', 1],
  ])
  expect(links.flatMap((l) => l.list.map((b) => b.id)).sort()).toEqual(['0', '1', '2', '3'])
  for (const node of [...left, ...right]) expect(node.offset - node.y).toBeCloseTo(node.size)
})

test('uneven bands stay centred on their labels and use a common scale', () => {
  const { left, right, links } = flowLayout(batches, 'amount')
  for (const bank of [left, right]) {
    bank.forEach((node, i) => {
      expect(node.y + node.size / 2).toBeCloseTo((180 * (i + 0.5)) / bank.length)
      expect(node.size).toBeLessThan(180 / bank.length)
    })
  }
  for (const link of links) {
    expect(link.size / link.weight).toBeCloseTo(left[0].size / left[0].weight)
    expect(link.source.list).toEqual(expect.arrayContaining(link.list))
    expect(link.target.list).toEqual(expect.arrayContaining(link.list))
  }
})

test('zone and date scope exclude returns, zero readings stay distinct from missing ones', () => {
  const data = {
    alerts: [],
    batches: [...batches, { ...batches[0], status: '已退回' }, { ...batches[0], date: '2026-12-16' }],
  }
  const { history } = report(data, { zone: '东', span: 1, date: '2026-12-17' }, 'received')
  const rows = recorded(history[0].list, 'received')
  expect(rows.map((b) => b.id)).toEqual(['0', '1'])
  expect(splitRows(rows, 'waste', 'received')[0].weight).toBe(5)
  expect(flowLayout(recorded(batches, 'received'), 'received').right.map((n) => n.name)).toEqual(['A', 'B'])
  expect(flowLayout([rows[1]], 'received').links).toEqual([])
  expect(flowLayout([], 'amount')).toEqual({ left: [], right: [], links: [] })
})

test('operating totals include in-progress batches even when no evidence has closed', () => {
  const scope = { zone: '东', span: 1, date: '2026-12-17' }
  const base = { zone: '东', company: '甲', date: scope.date, amount: 3 }
  const data = {
    alerts: [],
    companies: [],
    batches: [
      { ...base, status: '待审核' },
      { ...base, status: '运输中', handover: 2 },
      { ...base, status: '已处置', handover: 3, received: 3, disposed: 3, evidence: { closed: false } },
      { ...base, status: '已退回' },
      { ...base, status: '已签收', handover: 2, received: 2, date: '2026-12-16' },
    ],
  }
  const { history, previous, ranking } = report(data, scope, 'amount')
  expect(history[0]).toMatchObject({ amount: 9, handover: 5, received: 3, disposed: 3 })
  expect(previous[0]).toMatchObject({ amount: 3, received: 2 })
  expect(ranking[0]).toMatchObject({ name: '甲', amount: 9, disposed: 3 })
  expect(summary(data, scope).values).toEqual([0, 9, 5, 3, 0])
})
