import { describe, expect, it, vi } from 'vitest'
// controls.js registers a delegated click listener when the formatting helpers load.
vi.hoisted(() => vi.stubGlobal('document', { addEventListener: vi.fn() }))
import { companyFor, stages } from './trace-stages'
vi.unstubAllGlobals()

const row = { id: 'PC-001', name: '批次一', zone: '东区', date: '2026-12-17', status: '待审批' }
const batch = {
  ...row,
  company: '甲企业',
  site: '实验室',
  plate: '',
  destination: '',
  waste: '实验废液',
  amount: 2,
  handover: null,
  received: null,
  disposed: null,
}
const source = { ...row, company: batch.company, site: batch.site, usage: 1, name: '试剂' }
const data = {
  companies: [{ ...row, id: 'A', name: batch.company, type: '产废企业' }],
  sites: [],
  reagents: [],
}

describe('订单溯源', () => {
  it('收水联单使用合同和计划，缺少的接收与处置凭证保持待记录', () => {
    const pickup = {
      ...batch,
      kind: 'pickup',
      id: 'YW-001',
      handover: 2,
      batchLinks: { 合同: ['HT-1'], 申报计划: ['JH-1'], 计量记录: ['JL-YW-001-01'] },
    }
    const journey = stages(pickup, data)
    expect(journey).toHaveLength(10)
    expect(journey[1]).toMatchObject({ summary: 'HT-1', state: 'record' })
    expect(journey[2]).toMatchObject({ summary: 'JH-1', state: 'record' })
    expect(journey[4]).toMatchObject({ title: '收水联单', summary: 'YW-001' })
    expect(journey[6].info).toContain('JL-YW-001-01')
    expect(journey.slice(7).every((step) => step.state === 'pending')).toBe(true)
  })

  it('未办理时保留全部环节，缺失量不计为零', () => {
    const journey = stages({ ...batch, status: '已退回' }, data)
    expect(journey.map((step) => step.short)).toEqual([
      '企业',
      '试剂',
      '申报',
      '批次',
      '预约',
      '计量',
      '轨迹',
      '签收',
      '处置',
      '凭证',
    ])
    expect(journey[2].state).toBe('returned')
    expect(journey.slice(4).every((step) => step.state === 'pending')).toBe(true)
    expect(journey[7].summary).toBe('待登记')
    expect(journey[7].info.join('')).not.toContain('交接量 − 签收量')
  })
  it('企业档案在当前页查看，缺失或重名时不误选其他档案', () => {
    expect(stages(batch, data)[0]).toMatchObject({ card: 'company', target: '', state: 'record' })
    expect(companyFor(batch, data)?.id).toBe('A')
    for (const companies of [[], [...data.companies, { ...data.companies[0], id: 'B' }]]) {
      expect(companyFor(batch, { companies })).toBeUndefined()
      expect(stages(batch, { ...data, companies })[0]).toMatchObject({
        card: 'company',
        target: '',
        state: 'pending',
      })
    }
  })
  it('只把同企业同点位同日的试剂列为参考', () => {
    const reagents = [
      { ...source, id: 'R1', company: '乙企业' },
      { ...source, id: 'R2', site: '车间' },
      { ...source, id: 'R3', date: '2026-12-16' },
      { ...source, id: 'R4' },
    ]
    const step = stages(batch, { ...data, reagents })[1]
    expect(step.state).toBe('related')
    expect(step.summary).toContain('1 条')
    expect(step.card).toBe('reagent')
    expect(step.info.join('')).toContain('R4')
  })
  it('已处置订单可追查任务、量差及凭证，模拟轨迹仅作参考', () => {
    const steps = stages(
      {
        ...batch,
        status: '已处置',
        slot: '09:00',
        plate: '粤A',
        handover: 2,
        received: 1.8,
        disposed: 1.8,
        manifest: 'LD1',
        receipt: 'HZ1',
      },
      data,
    )
    expect(steps[4].target).toBe('tasks/PC-001')
    expect(steps[6].state).toBe('related')
    expect(steps[7].info.join('')).toContain('0.20 吨')
    expect(steps[9].info.join('')).toContain('LD1')
    expect(steps.filter((s) => s.card).map((s) => s.card)).toEqual([
      'company',
      'reagent',
      'declaration',
      'receive',
      'disposal',
      'receipt',
    ])
    expect(steps[2].title).toBe('产废申报')
    expect(steps[3].card).toBeUndefined()
    expect(steps.filter((s, i) => s.card || i === 3).every((s) => !s.target)).toBe(true)
  })
})
