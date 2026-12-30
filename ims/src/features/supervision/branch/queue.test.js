import { describe, expect, it } from 'vitest'
import { cases, filters, matches } from './queue'

const filing = { company: '示例企业', kind: 'filing', name: '报备', id: 'YW-01', status: '审核中',
  taskLabel: '审核报备', taskRole: '审批员', mine: true, date: '2026-12-15' }
const intake = { company: '新主体', id: 'ZR-1', kind: '新企业注册', status: '审核中', submittedAt: '2026-12-16' }
const pickup = { id: 'YW-02', kind: 'pickup', name: '拉水', company: '示例企业', status: '已接收',
  submittedAt: '2026-12-14', tripNo: 'CC-01', receiveId: 'JS-01', manifestNo: 'LS-01', receipt: 'HZ-01', billing: '已确认', date: '2026-12-17' }

describe('分局业务队列', () => {
  it('仅计本人在办事项，优先显示超时项，历史通过回执不重复计入', () => {
    const result = cases([pickup, { ...filing, overdue: true }, { ...filing, id: 'YW-03', mine: false }],
      [intake, { ...intake, id: 'ZR-2', status: '通过审核' }])
    expect(result.filter(filters.mine.test).map(x => x.id)).toEqual(['YW-01', 'ZR-1'])
    expect(result.filter(filters.pending.test).map(x => x.id)).toEqual(['YW-03'])
    expect(result.filter(filters.done.test).map(x => x.id)).toEqual(['YW-02'])
    expect(result.filter(filters.late.test).map(x => x.id)).toEqual(['YW-01'])
  })
  it('企业名、联单号和回执都能定位到同一单据', () => {
    const [record] = cases([pickup], [])
    for (const key of [' 示例企业 ', 'yw-02', 'ls-01', 'CC-01', 'js-01', 'HZ-01']) expect(matches(record, key)).toBe(true)
    expect(matches(record, 'ZR-1')).toBe(false)
  })
})
