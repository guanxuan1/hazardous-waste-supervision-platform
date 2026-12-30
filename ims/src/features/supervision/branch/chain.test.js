import { describe, expect, it } from 'vitest'
import { branchChain } from './chain'

const org = { company: '示例企业', companyId: 'QY-1', zone: '东部园区' }
const registration = { ...org, id: 'ZR-1', kind: '新企业注册', status: '通过审核', submittedAt: '12-01', reviewedAt: '12-02' }
const filing = { ...org, id: 'YW-1', kind: 'filing', status: '通过审核', profileVersion: 1 }
const agreement = { ...org, id: 'YW-2', kind: 'agreement', profileId: filing.id, profileVersion: 1, status: '合同有效' }
const annual = { ...org, id: 'YW-3', kind: 'annual', parent: agreement.id, status: '通过审核' }
const ready = { determined: true, permitted: true, preflight: [] }
const pickup = {
  ...org, id: 'YW-4', kind: 'pickup', parent: annual.id, status: '待转移', waterType: '清洗水', amount: 25,
  plate: '模拟车牌', driver: '示例司机', manifestNo: 'LS-YW-4', pickupStage: '待接单', pickupFlowVersion: 2, evidence: ready,
}
const verified = {
  ...pickup, acceptedAt: '09:00', arrivedAt: '09:30', pickupStage: '已核验',
  verifiedAmount: 2, verifiedType: pickup.waterType, verifiedSource: '流量计', verifiedAt: '09:35',
}
const delivered = {
  ...verified, status: '已接收', pickupStage: '已收水', collectType: pickup.waterType, receiveType: pickup.waterType,
  collected: 2, received: 2, collectSource: '流量计', receiveSource: '地磅', evidence: { ...ready, photo: true },
}
const complete = {
  ...delivered, disposed: 2, receipt: 'HZ-1', evidence: { ...delivered.evidence, proofAt: '12:00', closed: true },
  billing: '已确认', billHistory: [{ state: '已确认', receipt: 'HZ-1', amount: 2, time: '13:00' }],
}
const upstream = [filing, agreement, annual]
const progress = (row) => branchChain(row, upstream, [registration])
const current = (row) => progress(row).filter(step => step.state === 'current').map(step => [step.title, step.owner])

describe('按授权单据还原废水进度', () => {
  it('从原入驻申请到企业对账，唯一关联的每一张单据都能正向和反向定位', () => {
    const dossiers = [...upstream, complete]
    for (const row of [registration, ...dossiers]) {
      const chain = branchChain(row, dossiers, [registration])
      expect(chain.map(step => step.title)).toEqual([
        '企业注册', '环保审核', '基本信息报备', '合同签订', '年度计划审批', '收运申请与资质核验', '受理与派车',
        '司机接单', '到达现场', '核验废水类别与水量', '上传现场影像', '运输', '整车接收', '处理登记',
        '处置凭证与回执', '企业确认对账',
      ])
      expect(chain.every(step => step.state === 'done')).toBe(true)
      expect(chain.slice(0, 6).map(step => step.id)).toEqual(['ZR-1', 'ZR-1', 'YW-1', 'YW-2', 'YW-3', 'YW-4'])
      expect(chain[9].detail).toContain('2 吨')
      expect(chain[9].detail).not.toContain('25 吨')
    }
  })

  it('待入驻企业不能关联已有企业的历史单，找回密码和检测报告不生成业务链', () => {
    const pending = branchChain({ ...registration, status: '审核中' }, [...upstream, complete])
    expect(pending[1]).toMatchObject({ state: 'current', owner: '审批员' })
    expect(pending.slice(2).every(step => step.state === 'pending' && !step.id)).toBe(true)
    expect(branchChain({ ...registration, kind: '找回密码' }, [])).toEqual([])
    expect(branchChain({ ...annual, kind: 'quality' }, [])).toEqual([])
  })

  it('原合同引用历史报备，不用新版本或同名其他企业代替', () => {
    const old = { ...filing, effective: false }
    const change = { ...filing, id: 'YW-5', kind: 'change', parent: old.id, profileVersion: 2 }
    const chain = branchChain(pickup, [old, change, agreement, annual], [{ ...registration, companyId: 'QY-2' }])
    expect(chain[0].state).toBe('unknown')
    expect(chain[2]).toMatchObject({ id: old.id, state: 'done' })
    expect(chain[2].detail).toContain('历史版本')
    const missing = branchChain(pickup, [change, { ...agreement, companyId: 'QY-2' }, annual])
    expect(missing.slice(0, 4).every(step => step.state === 'unknown')).toBe(true)
    expect(branchChain(pickup, [agreement, annual, { ...old, zone: '其他园区' }])[2].state).toBe('unknown')
  })

  it('同一计划下多次拉水不随意选取，单笔查看不借用另一笔的回执及重量', () => {
    const other = { ...complete, id: 'YW-9', receipt: 'HZ-9' }
    const rows = [...upstream, other, pickup]
    expect(branchChain(annual, rows)[5]).toMatchObject({ state: 'unknown' })
    const chain = branchChain(pickup, rows)
    expect(chain[7].state).toBe('current')
    expect(JSON.stringify(chain)).not.toContain('HZ-9')
    expect(chain[13].state).toBe('pending')
  })

  it('退回和撤回显示本次状态，历史提交回执不代表本次通过', () => {
    expect(progress({ ...filing, status: '退回修改', returnReason: '补附件' })[2])
      .toMatchObject({ state: 'blocked', owner: '企业经办人', detail: expect.stringContaining('补附件') })
    expect(current({ ...annual, status: '审核中' })).toEqual([['年度计划审批', '审批员']])
    expect(current({ ...pickup, status: '草稿', withdrawnAt: '09:00', submissionReceipt: 'YW-4-1' }))
      .toEqual([['收运申请与资质核验', '企业经办人']])
    expect(current({ ...pickup, status: '待定性暂存/核查', taskRole: '审批员', taskLabel: '核查定性' }))
      .toEqual([['收运申请与资质核验', '审批员']])
    expect(current({ ...pickup, status: '处理中心确认', taskRole: '处置员', taskLabel: '回复作业时间' }))
      .toEqual([['受理与派车', '处置员']])
  })

  it.each([
    [pickup, '司机接单', '驾驶员'],
    [{ ...pickup, pickupStage: '已接单', acceptedAt: '09:00' }, '到达现场', '驾驶员'],
    [{ ...pickup, pickupStage: '已到达', arrivedAt: '09:30' }, '核验废水类别与水量', '驾驶员'],
    [verified, '上传现场影像', '驾驶员'],
    [{ ...verified, evidence: { ...ready, photo: true } }, '运输', '驾驶员'],
    [{ ...delivered, status: '转移中' }, '整车接收', '处置员'],
    [delivered, '处理登记', '处置员'],
    [{ ...delivered, receipt: 'HZ-1', disposed: 2 }, '处置凭证与回执', '处置员'],
    [{ ...complete, billing: undefined }, '企业确认对账', '处置员'],
    [{ ...complete, billing: '待企业确认', billHistory: undefined }, '企业确认对账', '企业经办人'],
  ])('下一步 %s → %s', (row, title, owner) => {
    expect(current(row)).toEqual([[title, owner]])
  })

  it('历史在途联单不伪造接单、到达和核验结果，旧流程仍先上传影像再确认收水', () => {
    const old = { ...pickup, pickupStage: undefined, pickupFlowVersion: undefined }
    const chain = progress({ ...old, status: '转移中', collected: 2 })
    expect(chain.slice(7, 11).map(step => step.state)).toEqual(['unknown', 'unknown', 'unknown', 'unknown'])
    expect(chain[12].state).toBe('current')
    expect(current(old)).toEqual([['上传现场影像', '驾驶员']])
    expect(current({ ...old, evidence: { ...ready, photo: true } })).toEqual([['核验废水类别与水量', '驾驶员']])
  })

  it('净重模式在核验站点后直接开始接水，监管展示实际来源与本站净重', () => {
    const onSite = { ...pickup, meteringVersion: 1, pickupStage:'已到达', arrivedAt:'09:30', siteCheckedAt:'09:31' }
    expect(progress(onSite)[9]).toMatchObject({ state:'current', detail:'待开始接水' })
    expect(progress({...onSite,pumpingAt:'09:32'})[9]).toMatchObject({ state:'current', detail:'待登记实测量' })
    const row = { ...verified, meteringVersion:1, measurementMode:'net', verifiedSource:'驾驶员申报本站净重' }
    expect(progress(row)[9]).toMatchObject({ state:'done', detail:expect.stringContaining('2 吨 · 驾驶员申报本站净重') })
    expect(current(row)).toEqual([['上传现场影像','驾驶员']])
  })

  it('佐证只采用本任务的现场影像与当前回执、接收量一致的处置凭证', () => {
    const file = { purpose: '处置凭证', task: pickup.id, receipt: 'HZ-1', received: 2, sha256: '示例摘要', time: '13:00' }
    const row = { ...complete, evidence: { ...ready, closed: true } }
    for (const bad of [{ task: 'YW-9' }, { receipt: 'HZ-9' }, { received: 3 }, { sha256: '' }]) {
      const result = progress({ ...row, files: [{ ...file, ...bad }] })
      expect(result[14].state).toBe('current')
      expect(result[15].state).toBe('pending')
    }
    const photo = { ...file, purpose: '现场影像', task: 'YW-9' }
    expect(progress({ ...verified, files: [photo] })[10].state).toBe('current')
    const chain = progress({ ...row, files: [file, { ...photo, task: pickup.id }] })
    expect(chain[10].state).toBe('done')
    expect(chain[14].state).toBe('done')
  })

  it('同车多站或车载预处理导致磅单重量变化，企业仍按本站收水量对账', () => {
    const legacy = { ...complete, received: 1.8, disposed: 1.7 }
    expect(progress(legacy)[15].state).toBe('done')
    expect(progress({...legacy, billingAmount:1.7})[15].state).toBe('blocked')
    const trip = { ...complete, tripNo: 'CC-1', received: 7.6, disposed: 6.9, billingAmount: 2 }
    expect(progress(trip).every(s => s.state === 'done')).toBe(true)
    expect(progress({ ...trip, billHistory: [{ ...trip.billHistory[0], amount: 6.9 }] })[15].state).toBe('blocked')
  })

  it('对账受证据和异常影响，失效回执不能作为企业确认凭据', () => {
    const missing = ['关联异常待复核']
    const issue = { ...complete, billing: '待更正', evidence: { ...complete.evidence, closed: false, preflight: missing, missing } }
    expect(progress(issue)[15]).toMatchObject({ state: 'blocked', owner: '复核员' })
    expect(progress({ ...complete, billHistory: [{ state: '已确认', receipt: '旧回执', amount: 2 }] })[15].state).toBe('blocked')
  })
})
