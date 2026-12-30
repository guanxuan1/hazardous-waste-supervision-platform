import { describe, expect, it } from 'vitest'
import { stationRows } from './water-measurements'
import { riskSignals } from './risk-signals'

describe('废水站点计量', () => {
  it('只比较同一站点的申请量与实测量，整车接收量和处理量不计作站点偏差', () => {
    const trip = { kind: 'pickup', tripNo: 'CC-1', received: 7.6, disposed: 6.9 }
    const rows = stationRows([
      { ...trip, amount: 5, collected: 4.8 },
      { ...trip, amount: 3.2, verifiedAmount: 3.2 },
      { ...trip, collected: 0 },
      { ...trip, amount: 2 },
      { kind: 'annual', amount: 5, collected: 1 },
    ])
    expect(rows.map(r => r.difference)).toEqual([-0.2, 0, null])
    expect(rows.map(r => r.assessment)).toEqual(['低于申请量', '无偏差', '缺少申请量'])
  })

  it('已说明的站点偏差不触发预警，按水种和计划累计收运量并关联原工单', () => {
    const plan = { id: 'ND-1', kind: 'annual', status: '通过审核',
      planLines: [{ waterType: '清洗水', amount: 3 }, { waterType: '漂洗水', amount: 1 }] }
    const stop = { kind: 'pickup', tripNo: 'CC-1', parent: 'ND-1', waterType: '清洗水',
      amount: 2, collected: 1.6, differenceReason: '现场核实', received: 4.5 }
    const data = { dossiers: [plan, stop, { ...stop, parent: 'ND-2' }, { ...stop, waterType: '漂洗水', collected: 1 }], alerts: [] }
    expect(riskSignals({ data })).toEqual([])
    data.dossiers.push({ ...stop, id: 'YW-3' })
    data.alerts.push({ id: 'G-1', source: 'ND-1', type: '收运超过计划', status: '复核中' })
    const signals = riskSignals({ data })
    expect(signals).toHaveLength(1)
    expect(signals[0]).toMatchObject({ id: 'ND-1', type: '收运超过计划', status: '已有工单' })
    expect(signals[0].reason).toContain('清洗水 已收运 3.2 吨')
  })
})
