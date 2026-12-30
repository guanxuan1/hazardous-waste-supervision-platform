import { expect, test } from 'vitest'
import { confirmationDate, groupTrips, quantity, tonnes, variance, waterTotals } from './waterTotals'
import { actionPath, deadline } from './water-tasks'
import { pickupAction } from './ledger'
import { workQueue } from './work-queue'

const trip = {
  tripNo:'C-1', receiveId:'S-1', received:3.2, receiveDay:'2026-12-01', disposeDay:'2026-12-03',
  disposed:2.9, collectDay:'2026-11-30', receipt:'H-1', receiptAt:'2027-01-01',
}
const a = { ...trip,id:'A', company:'甲企业', collected:1.9, amount:2, billingAmount:3.2, billing:'已确认',
  billHistory:[{state:'已确认',time:'2027-02-01'}, {state:'补件',time:'2027-03-01'}] }
const b = { ...trip,id:'B', company:'乙企业', collected:1.5, amount:1.3, billing:'对账待核实' }

test('现场、接收、处理、回执、对账分月统计，重复行和补件不改归期', () => {
  const rows=[a,b,a]
  expect(tonnes(waterTotals(rows,'2026-11').stops,'collected')).toBe(3.4)
  expect(waterTotals(rows,'2026-12').received).toEqual([a])
  expect(waterTotals(rows,'2026-12').processed).toEqual([a])
  expect(waterTotals(rows,'2027-01').rate).toBe(50)
  expect(tonnes(waterTotals(rows,'2027-02').billed,'billingAmount')).toBe(1.9)
  expect(waterTotals(rows,'2027-03').billed).toEqual([])
  expect(confirmationDate(a)).toBe('2027-02-01')
  expect(groupTrips(rows)[0].stops).toHaveLength(2)
})
test('按次站搜索可定位整车接收和处理，站点对账仍逐单筛选', () => {
  const rows = waterTotals([a,b], '', ' 乙企业 ')
  expect(rows.received).toHaveLength(1)
  expect(tonnes(rows.received,'received')).toBe(3.2)
  expect(tonnes(rows.processed,'disposed')).toBe(2.9)
  expect(rows.stops).toEqual([b])
  expect(rows.rate).toBe(0)
  expect(rows.billed).toEqual([])
  expect(waterTotals([a,b], '', 'S-1').issued).toHaveLength(2)
})
test('缺少现场水量不回填整车重量，偏差以千克保留正负号', () => {
  expect(quantity({received:12}, 'collected')).toBeUndefined()
  expect(quantity({billingAmount:12,received:12}, 'billingAmount')).toBeUndefined()
  expect(variance({amount:1,received:12})).toBeNull()
  expect(variance(a)).toBe(-0.1)
  expect(variance(b)).toBe(0.2)
})
test('待调度与待确认时段保留转运期限，处理中心回复后不再展示回复期限', () => {
  const item={kind:'pickup',dueDay:'2026-12-18',transferDueDay:'2026-12-20'}
  for (const status of ['待调度','待确认时段']) expect(deadline({...item,status})).toBe('转运 2026-12-20')
  expect(deadline({...item,status:'处理中心确认',repliedAt:'2026-12-17'})).toBe('转运 2026-12-20')
  expect(deadline({...item,status:'已接收'})).toBe('')
})
test('司机异常在产业中心待办，转交后才进入环境局，交接异议复核后仍需中心办结', () => {
  const alert = {id:'R1',source:'YW-1',handling:'产业中心',status:'待核查',events:[]}
  const row = {id:'YW-1',kind:'pickup',canManageTransport:true}
  const inbox = (role, alerts, record) => workQueue({current:{role},role,can:r=>r===role,
    data:{alerts,dossiers:[record]}},[])
  expect(inbox('核查员',[alert],{ ...row,canManageTransport:false })).toHaveLength(0)
  expect(inbox('运维员',[alert],row)[0].next).toBe('核实异常')
  const transferred = {...alert,handling:'环境局'}
  expect(inbox('核查员',[transferred],{ ...row,canManageTransport:false })[0].next).toBe('提交核查')
  expect(inbox('运维员',[{...transferred,status:'已办结'}],{...row,handoverAlert:'R1',handoverReview:'待中心办结'})[0].next).toBe('核实异常')
  expect(inbox('运维员',[{...alert,status:'已办结'}],row)).toHaveLength(0)
})

test('本人新单排在历史补录之前，未指派单和已完成事项不生成个人待办', () => {
  const current = {role:'驾驶员',type:'employee'}
  const task = {kind:'pickup', status:'待转移', date:'2026-12-16', company:'甲企业', mine:true, taskRole:'驾驶员', taskLabel:'确认接单'}
  const dossiers = [{...task,id:'old', legacyPickup:true, date:'2026-12-17'}, {...task,id:'new'},
    {...task,id:'not-mine',mine:false}, {...task,id:'completed',taskRole:''}]
  const tasks = workQueue({data:{dossiers},current,role:current.role,can:()=>false},[])
  expect(tasks.map(r=>r.id)).toEqual(['new','old'])
  const historical = {...task,id:'old', legacyPickup:true,status:'已接收',evidence:{photo:false}}
  expect(pickupAction(historical)).toBe('upload')
  expect(actionPath(historical,'驾驶员')).toBe('outfall/old')
  expect(actionPath({...historical,billing:'待企业确认'},'审批员')).toBe('water/old')
})
