import { describe, expect, it, vi } from 'vitest'
vi.mock('../../components/operations/ui.js', () => ({ btn: label => label }))
import { batchOps } from './batch-actions.js'
import { confirmManifest, pendingParties } from '../workspace/regulation.js'

const batch = {
  id: 'PC-test', status: '已处置', disposed: 0.019, manifestStatus: '已确认',
  receipt: 'HZ-test', manifest: 'LD-test', manifestRevision: 2, evidence: { proofAt: '10:00' },
}
const enterprise = { can: (...roles) => roles.includes('企业经办人'), asOf: '2026-12-17 10:20:30' }
const receiver = { can: (...roles) => roles.includes('处置员') }

describe('按当前版本和岗位显示下一步', () => {
  it('确认方、联单和回执使用当前记录，已确认方不重复操作', async () => {
    const act = vi.fn()
    const form = vi.fn()
    confirmManifest({ ...enterprise, act, form }, batch)
    const [, fields, save] = form.mock.calls[0]
    expect(fields.filter(f => !f.displayOnly).map(f => f.key)).toEqual(['at', 'note'])
    await save({ at: '2026-12-17T10:20:30', note: '测试' })
    const [action, key, id, record] = act.mock.calls[0]
    expect([action, key, id]).toEqual(['collect', 'batches', batch.id])
    expect(record).toMatchObject({ party: '企业经办人', manifest: batch.manifest, receipt: batch.receipt })
    const confirmed = { ...batch, observations: [{ ...record, manifestRevision: 2 }] }
    expect(pendingParties(enterprise, confirmed)).toEqual([])
    expect(pendingParties(receiver, confirmed)).toEqual(['处置员'])
    expect(pendingParties(enterprise, { ...confirmed, manifestRevision: 3 })).toEqual(['企业经办人'])
    expect(pendingParties(enterprise, { ...confirmed, receipt: 'HZ-2' })).toEqual(['企业经办人'])
    expect(pendingParties(enterprise, { ...batch, manifestStatus: '办理中' })).toEqual([])
  })

  it('证据闭环后分别由处置员发起和企业确认，完成后收起操作', () => {
    const closed = { ...batch, evidence: { proofAt: '10:00', closed: true },
      observations: ['处置员','企业经办人'].map(party => ({ kind:'confirm', party,
        manifest:batch.manifest, receipt:batch.receipt, manifestRevision:2 })) }
    expect(batchOps({ ...batch, evidence: {} }, receiver)).toContain('回传处置凭证')
    expect(batchOps(batch, enterprise)).toContain('确认联单')
    expect(batchOps(closed, receiver)).toContain('发起对账')
    expect(batchOps(closed, enterprise)).toBe('')
    const pending = { ...closed, billing:'待企业确认' }
    expect(batchOps(pending, receiver)).toBe('')
    expect(batchOps(pending, enterprise)).toContain('确认对账')
    expect(batchOps({ ...pending, billing:'已确认' }, enterprise)).toBe('')
  })
})

import { appointment, bookingDay, canCollect, canReview, isDemo } from './demo-pc.js'

describe('东莞本地模拟办理', () => {
  const site = {company:'甲',name:'化验室',code:'A'}
  const contract = {company:'甲',status:'生效中',destination:'中心甲',date:'2026-06-01',expiry:'2027-06-01'}
  const data = {
    companies:['中心甲','中心乙'].map(name=>({name,type:'处置单位',status:'正常'})),
    contracts:[contract], wastes:[{code:'A',name:'实验室废液'}], batches:[],
  }
  it('唯一有效去向才带入，过期、歧义或历史分类冲突需人工选择', () => {
    const day = '2026-12-30'
    expect(appointment({data},site,day)).toMatchObject({destination:'中心甲',type:'实验室废液'})
    expect(appointment({data},site,'2027-06-02').destination).toBe('')
    const other = {...data,contracts:[contract,{...contract,destination:'中心乙'}],
      batches:['液态危险废物','实验室废液'].map(objectClass=>({...site,site:site.name,evidence:{determined:true},objectClass}))}
    expect(appointment({data:other},site,day)).toMatchObject({destination:'',type:''})
  })
  it('采用服务器本地日期，时段已过会选择次日，不早于业务日', () => {
    const today = '2026-12-17'
    expect(bookingDay({today,asOf:'2026-12-31T09:59:59'})).toBe('2026-12-31')
    expect(bookingDay({today,asOf:'2026-12-31T10:00:00'})).toBe('2027-01-01')
    expect(bookingDay({today,asOf:'2025-12-31T11:00:00'})).toBe(today)
  })
  it('只对明确申请核定且有企业预约意向的模拟申报展示合并审批',()=>{
    const branch = { demoPc:true, role:'审批员' }
    const pending = {demoBatch:true, demoBooking:{slot:'2026-12-30 10:00–12:00'}, status:'待定性暂存/核查',
      resumeStatus:'待审批', certainty:'申请核定'}
    expect(canReview(branch,pending)).toBe(true)
    expect(canReview({...branch,role:'核查员'},pending)).toBe(false)
    expect(canReview(branch,{...pending,certainty:'存在争议'})).toBe(false)
    expect(isDemo({},pending)).toBe(false)
    expect(canReview(branch,{...pending,demoBatch:false})).toBe(false)
  })
  it('已交接才开放采集，普通模式和已登记的异常读数不显示一键覆盖',()=>{
    const c={demoPc:true,role:'运维员'}
    const row={status:'在途',handoverAt:'2026-12-30 11:00:00',task:'YS-01',evidence:{photo:true}}
    expect(canCollect(c,row)).toBe(true)
    expect(canCollect({...c,role:'驾驶员'},row)).toBe(true)
    expect(canCollect({...c,role:'审批员'},row)).toBe(false)
    expect(canCollect({...c,demoPc:false},row)).toBe(false)
    expect(canCollect(c,{...row,canSimulateCollection:false})).toBe(false)
    expect(canCollect(c,{...row,status:'已签收'})).toBe(false)
    expect(canCollect(c,{...row,observations:['scale','level','flow','duration','gps'].map(kind=>({kind,quality:'失效'}))})).toBe(false)
  })
})
