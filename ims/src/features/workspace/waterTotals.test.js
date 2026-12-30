import { expect, test } from 'vitest'
import { groupTrips, tonnes, waterTotals } from './waterTotals'

const trip = {
  tripNo: 'T-01', plate: '测试车', collectDay: '2026-11-30',
  receiveId: 'R-1', received: 3.1, receiveDay: '2026-12-01',
  disposed: 3, receipt: 'H-1', receiptAt:'2026-12-02 19:30', disposeDay: '2026-12-02', billing: '已确认',
  billHistory: [{ time: '2026-12-03 16:01:00' }],
}
const first = { ...trip, id: 'YW-01', stopIndex: 1, collected: 1.9 }
const second = { ...trip, id: 'YW-02', stopIndex: 2, collected: 1.5 }
test('同车多站按站对账、按车接收处理，按各自业务日期跨月归集', () => {
  const rows = [second,first]
  expect(groupTrips(rows)[0].stops).toEqual([first,second])
  const nov = waterTotals(rows, '2026-11')
  expect(tonnes(nov.stops, 'collected')).toBe(3.4)
  expect(nov.received).toHaveLength(0)
  const dec = waterTotals(rows, '2026-12')
  expect(dec.stops).toHaveLength(0)
  expect(tonnes(dec.received,'received')).toBe(3.1)
  expect(tonnes(dec.processed,'disposed')).toBe(3)
  expect(tonnes(dec.billed,'billingAmount')).toBe(3.4)
})
test('同车两单一张回执，一单确认一单异议，按回执月份对账率为 50%', () => {
  const rows = [first,{ ...second, billing: '对账待核实' }]
  expect(waterTotals(rows, '2026-11').rate).toBeNull()
  const dec = waterTotals(rows,'2026-12')
  expect(dec.received).toHaveLength(1)
  expect(dec.issued).toHaveLength(2)
  expect(dec.confirmed).toBe(1)
  expect(dec.rate).toBe(50)
})
test('同一车牌不同车次独立计算，处理量据实计入，未出回执不计对账率', () => {
  const next = { ...first, id: 'YW-03', tripNo: 'T-02', receiveId: 'R-2', receipt: null, billing: '待确认' }
  const totals = waterTotals([first,next], '')
  expect(totals.received).toHaveLength(2)
  expect(totals.processed).toEqual([first,next])
  expect(totals.issued).toEqual([first])
  expect(totals.billed).toEqual([first])
})
test('旧单有接收编号按编号合并，否则逐单归集，预约量不替代实测量', () => {
  const rows = ['a','b','c','d'].map((id,i)=>({id,receiveId:i<2?'R-3':undefined, amount:9}))
  expect(groupTrips(rows)).toHaveLength(3)
  expect(waterTotals(rows,'').stops).toEqual([])
  expect(tonnes([{collected:1.001},{collected:2.002}], 'collected')).toBe(3.003)
})
