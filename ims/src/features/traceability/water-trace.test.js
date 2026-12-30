import { describe, expect, it, vi } from 'vitest'
vi.hoisted(() => vi.stubGlobal('document', { addEventListener: vi.fn() }))
import { matches, sameTrip, traceOrders, variance } from './water-trace'
import { stages, weight } from './trace-stages'
import { canVisit, modulesFor } from '../../router/audience'
vi.unstubAllGlobals()

const a = {
  id:'YW-2612-201', manifestNo:'LS-A', batchNo:'B-A', company:'企业甲', waterType:'清洗废水',
  kind:'pickup', status:'已接收', tripNo:'CC-1', stopIndex:1, plate:'模拟车', zone:'西部园区',
  amount:2, collected:1.9, received:3.1, disposed:3, billingAmount:1.9, billing:'已确认',
  receipt:'HZ-A', receiveId:'JS-1', handoverAlert:'YY-1',
}
const b = { ...a, id:'YW-2612-202', manifestNo:'LS-B', batchNo:'B-B', company:'企业乙',
  stopIndex:2, amount:1.5, collected:1.5, billing:'待企业确认', billingAmount:1.5, handoverAlert:undefined }
const scope = {
  dossiers:[b, a, { id:'YW-0', kind:'pickup', status:'处理中心确认' }, { kind:'annual', id:'YW-1' }],
  alerts:[{ source:a.id, id:'GD-1' }, { source:'YW-0', id:'GD-2' }],
}

describe('D-1 收水联单溯源球', () => {
  it('各端只有一个图谱入口，旧水单书签可用，旧 PC 和未授权入口不可用', () => {
    for (const role of ['企业经办人', '处置员', '驾驶员', '审批员', '运维员']) {
      expect(modulesFor(role).flatMap(m => m.items).filter(x => x.path === 'traceability')).toHaveLength(1)
      expect(canVisit(role, '#trace/YW-2612-201')).toBe(true)
      expect(canVisit(role, '#trace/PC-2612-201')).toBe(false)
    }
    expect(canVisit('访客', '#traceability')).toBe(false)
  })
  it('只按授权联单建图，演示显示东莞市，源档案不改，未受理申请不冒充联单', () => {
    const rows = traceOrders(scope, '审批员', '东莞市')
    expect(rows.map(r => r.manifest)).toEqual(['LS-B', 'LS-A'])
    expect(rows[1].zone).toBe('东莞市')
    expect(a.zone).toBe('西部园区')
    expect(traceOrders({dossiers:[], alerts:[]}, '驾驶员')).toEqual([])
    expect(traceOrders({dossiers:[{...a, manifestNo:undefined}], alerts:[]}, '驾驶员')[0].manifest).toBe(a.id)
  })
  it('按整车回执反查到两单，按站序切换，现场偏差独立于整车实收', () => {
    const rows = traceOrders(scope, '审批员')
    expect(rows.filter(r => matches(r, 'hz-a'))).toHaveLength(2)
    for (const key of ['ls-a', 'B-A', 'YW-2612-201', 'CC-1', 'JS-1', 'YY-1', 'GD-1']) expect(matches(rows[1], key)).toBe(true)
    expect(matches(rows[1], 'GD-2')).toBe(false)
    const trip = sameTrip(rows, rows[1])
    expect(trip.map(r=>r.id)).toEqual([a.id,b.id])
    expect(trip.map(variance)).toEqual([-0.1,0])
    expect(trip.map(r=>stages(r,scope,[]).at(-1).summary)).toEqual(['已确认','待企业确认'])
    const single = traceOrders({dossiers:[a],alerts:[]}, '驾驶员')
    expect(sameTrip(single, single[0])).toHaveLength(1)
    expect(stages(single[0],scope,[]).map(s=>s.short)).not.toContain('对账')
  })
  it('保留一千克的现场差值，未计量和零差值可区分', () => {
    const [row] = traceOrders({dossiers:[{...a,collected:1.999}],alerts:[]}, '审批员')
    expect(weight(variance(row))).toBe('-0.001 吨')
    expect(weight(0)).toBe('0.00 吨')
    expect(weight(null)).toBe('待登记')
  })
  it('同车牌不同车次不联查，无本站实测不计算偏差', () => {
    const rows = traceOrders({dossiers:[a,{...b, tripNo:'CC-2', collected:null}],alerts:[]}, '审批员')
    expect(sameTrip(rows,rows[0])).toHaveLength(1)
    expect(variance(rows[1])).toBeNull()
  })
})
