import { test, expect } from 'vitest'
import { dispatchPaths, waterMap, waterTotals } from './screenData'
import routes from '../../../../../backend/waste-regulation/src/main/resources/demo/dongguan-routes.json'

test('同车多站的地图连线按站序前往下一站，筛选单站不跳到终点', () => {
  const [first, second, destination] = routes.places.slice(0,3).map(r=>r.name)
  const common = {tripNo:'T-1',plate:'车1',status:'待转移',destination}
  const a = {...common,id:'A',company:first,stopIndex:1}
  const b = {...common,id:'B',company:second,stopIndex:2}
  expect(dispatchPaths([b,a],[a]).map(r=>r.target)).toEqual([second])
  expect(dispatchPaths([b,a],[a,b]).map(r=>r.target)).toEqual([second,destination])
  const map = waterMap({rows:[{name:first},{name:second},{name:destination}]}, [b,b])
  expect(map.byName.get(first).water).toHaveLength(0)
  expect(map.byName.get(second).water).toEqual([b])
  expect(map.byName.get(destination).water).toEqual([b])
})

test('按实际收运和接收日期分别归集，不用预约量替代实测量', () => {
  const previous = { id: 'YW-1', amount: 4.8, collected: 4.8, received: 4.5, collectDay: '2026-11-30', receiveDay: '2026-12-01' }
  const open = { amount: 3, collected: 2.8, collectDay: '2026-12-17' }
  const diff = { ...previous, id: 'YW-2', collectDay: '2026-12-01', collected: 9.8, received: 9.6 }
  const rows = [previous, open, diff, { amount: 4 }]
  expect(waterTotals(rows,'2026-11')).toMatchObject({ inflow: 4.8, received: 0 })
  expect(waterTotals(rows,'2026-12')).toMatchObject({
    inflow: 12.6, received: 14.1, matched: [], waiting: [open], gaps: [open, diff],
  })
})
