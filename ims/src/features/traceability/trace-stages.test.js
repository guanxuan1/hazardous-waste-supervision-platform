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
    const journey = stages(pickup, data, [])
    expect(journey).toHaveLength(10)
    expect(journey[1]).toMatchObject({ summary: 'HT-1', state: 'record' })
    expect(journey[2]).toMatchObject({ summary: 'JH-1', state: 'record' })
    expect(journey[4]).toMatchObject({ title: '收水联单', summary: 'YW-001' })
    expect(journey[6].info).toContain('JL-YW-001-01')
    expect(journey.slice(7).every((step) => step.state === 'pending')).toBe(true)
  })

  const names = ['试剂消耗', '产废监测', '申报审批', '批次建立', '收运预约', '任务派车', '现场计量',
    '在途定位', '末端签收', '处置回执', '联单确认', '凭证回传']
  const rows = names.map((name) => ({ name, done: name === '批次建立', detail: '' }))
  it('按接口顺序列出所有环节，退回和缺失量独立呈现', () => {
    const journey = stages({ ...batch, status: '已退回' }, data, rows)
    expect(journey.map((step) => step.title)).toEqual(names)
    expect(journey[2].status).toBe('已退回')
    expect(journey.slice(4).every((step) => step.status === '待补齐')).toBe(true)
    expect(journey[8].summary).toBe('待登记')
    expect(journey[8].info.join('')).not.toContain('交接量 − 签收量')
    expect(stages(batch, data, [])).toEqual([])
  })

  it('十五项校验保留属性、资质和影像，新增环节不会丢失', () => {
    const all = [...rows]
    all.splice(0, 0, { name: '属性判定', done: true, detail: '液态危险废物' })
    all.splice(6, 0, { name: '接收资质', done: false, detail: '待确认' })
    all.splice(8, 0, { name: '现场影像', done: true, detail: '任务1' })
    all[1] = { name: '试剂消耗', done: true, detail: '不适用' }
    const journey = stages(batch, data, all)
    expect(journey.map((s) => s.title)).toEqual(all.map((s) => s.name))
    expect(journey[1].status).toBe('不适用')
    expect(journey[1].summary).toBe('本批无需核验此项')
    expect(journey[6].status).toBe('待补齐')
    expect(journey[8].status).toBe('已记录')
    expect(new Set(journey.map((s) => s.short)).size).toBe(15)
    const extra = { name: '新增校验', done: false, detail: '待办事项' }
    expect(stages(batch, data, [extra])[0]).toMatchObject({ title: extra.name, summary: extra.detail, status: '待补齐' })
  })

  it('企业档案保留在批次建立中，缺失或重名时不误选', () => {
    expect(stages(batch, data, rows)[3]).toMatchObject({ card: 'company', target: '', state: 'record' })
    expect(companyFor(batch, data)?.id).toBe('A')
    for (const companies of [[], [...data.companies, { ...data.companies[0], id: 'B' }]]) {
      expect(companyFor(batch, { companies })).toBeUndefined()
      expect(stages(batch, { ...data, companies }, rows)[3].info).toContain('未匹配企业档案')
    }
  })

  it('同日同点位试剂记录仅作参考，不能补足本批分摊证据', () => {
    const reagents = [
      { ...source, id: 'R1', company: '乙企业' },
      { ...source, id: 'R2', site: '车间' },
      { ...source, id: 'R3', date: '2026-12-16' },
      { ...source, id: 'R4' },
    ]
    const step = stages(batch, { ...data, reagents }, rows)[0]
    expect(step.status).toBe('待补齐')
    expect(step.card).toBe('reagent')
    expect(step.info.join('')).toContain('R4')
    expect(step.info.join('')).not.toMatch(/R[123]/)
  })

  it('派车、交接重量、回执和模拟轨迹不能替代本批计量、定位、联单或附件证据', () => {
    const evidence = rows.map((r) => ({ ...r, done: ['申报审批', '批次建立', '收运预约', '任务派车', '末端签收', '处置回执'].includes(r.name) }))
    evidence[6].detail = '0 / 3 类重量来源，作业时长待核'
    const steps = stages(
      {
        ...batch, status: '已处置', slot: '09:00', plate: '粤A', handover: 2, received: 1.8, disposed: 1.8,
        manifest: 'LD1', receipt: 'HZ1', trust: { layers: [{ items: [
          { name: '两端量差', stage: '签收', status: '待复核' },
          { name: '电子联单', stage: '凭证', status: '待补证' },
          { name: '人工复核', stage: '凭证', status: '待复核', detail: '1 单未办结' },
        ] }] },
      },
      data, evidence,
    )
    expect(steps[4].target).toBe('tasks/PC-001')
    expect(steps[5].status).toBe('已记录')
    expect(steps[6].status).toBe('待补齐')
    expect(steps[6].summary).toContain('0 / 3')
    expect(steps[6].target).toBe('handover/PC-001')
    expect(steps[7].status).toBe('待补齐')
    expect(steps[8].info.join('')).toContain('0.20 吨')
    expect(steps[8].status).toBe('已记录 · 待复核')
    expect(steps[9].status).toBe('已记录')
    expect(steps[10].items[0].name).toBe('电子联单')
    expect(steps[10].info.join('')).toContain('LD1')
    expect(steps[10].status).toBe('待补齐')
    expect(steps[11].status).toBe('待补齐')
    expect(steps[11].items).toHaveLength(0)
  })
})
