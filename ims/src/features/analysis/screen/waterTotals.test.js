import { test, expect } from 'vitest'
import { waterTotals } from './screenData'

test('按实际收运和接收日期分别归集，不用预约量替代实测量', () => {
  const previous = { amount: 99, collected: 4.8, received: 4.8, collectDay: '2026-11-30', receiveDay: '2026-12-01' }
  const open = { amount: 3, collected: 2.8, collectDay: '2026-12-17' }
  const diff = { ...previous, collectDay: '2026-12-01', collected: 9.8, received: 9.6 }
  const rows = [previous, open, diff, { amount: 4 }]
  expect(waterTotals(rows,'2026-11')).toMatchObject({ inflow: 4.8, received: 0 })
  expect(waterTotals(rows,'2026-12')).toMatchObject({
    inflow: 12.6, received: 14.4, matched: [previous], waiting: [open], gaps: [diff],
  })
})
