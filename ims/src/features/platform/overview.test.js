import { expect, test } from 'vitest'
import { atStage, batchPeriod, breakdown, countStatus } from './overview'

test('stage gauges and details count recorded weights, including zero, independently', () => {
  const rows = [{ received: 1, disposed: 0 }, { received: 0, disposed: null }, { received: null }]
  expect(atStage(rows, 'received')).toEqual(rows.slice(0, 2))
  expect(atStage(rows, 'disposed')).toEqual([rows[0]])
  expect(atStage([], 'disposed')).toEqual([])
})

test('a seven-day range includes the business day and six preceding days across a year boundary', () => {
  const rows = ['2026-12-25', '2026-12-26', '2027-01-01', '2027-01-02'].map((date) => ({ date }))
  expect(batchPeriod(rows, '2027-01-01', 7)).toEqual(rows.slice(1, 3))
  expect(batchPeriod(rows, '2027-01-01', 0)).toEqual(rows)
})

test('waste mix orders by count while company rankings use declared weight', () => {
  const rows = [
    { company: '甲', waste: '废油', amount: 8 },
    { company: '乙', waste: '废液', amount: 1 },
    { company: '乙', waste: '废液', amount: 2 },
  ]
  expect(breakdown(rows, 'waste')[0]).toEqual({ name: '废液', count: 2, amount: 3 })
  expect(breakdown(rows, 'company')[0]).toEqual({ name: '甲', count: 1, amount: 8 })
})

test('missing categories stay visible and an empty scope adds no records', () => {
  expect(breakdown([{ waste: '', amount: 0 }], 'waste')).toEqual([{ name: '未分类', count: 1, amount: 0 }])
  expect(breakdown([], 'company')).toEqual([])
  expect(countStatus([], '在线')).toBe(0)
  expect(countStatus([{ status: '待核查' }, { status: '复核中' }], '待核查')).toBe(1)
})
