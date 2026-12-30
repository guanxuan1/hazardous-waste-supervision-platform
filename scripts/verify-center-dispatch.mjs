// Historical PC batch UI only. The D-1 dispatch check is verify-dongguan-collaboration.mjs --fresh.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { withCollaboration } from './fixtures/pc-collaboration.mjs'

await withCollaboration(async ({api,context,origin,instance,staff,org}) => {
  let state=await api('state')
  const original=state.data.batches.find(b=>b.status==='待派车' && b.destination===org.name)
  const west={...original}
  const east=state.data.batches.find(b=>b.status==='待派车' && b.destination!==org.name)
  assert.ok(!west.canDispatch)
  const act=async (action,fields,host=origin,id=west.id,status=200)=>{
    const out=await api('action',{version:state.version,key:'batches',id,action,fields},status,host)
    if (out) state=out
  }
  await act('save',{company:original.company,site:original.site,code:original.code,amount:0.019,manifest:'LD-WEST-TEST'},origin,'')
  west.id=state.data.batches.find(b=>b.manifest==='LD-WEST-TEST').id
  await act('classify',{objectClass:'液态危险废物',route:'液态危险废物',note:'模拟鉴别'})
  await act('approve',{note:'模拟审批'})
  await act('book',{slot:'2026-12-18 10:00–12:00',destination:org.name})
  await act('verifyPermit',{destination:org.name,scope:west.code,expiry:'2029-01-01',note:'模拟核验'})
  assert.equal((await api('health')).instance.slice(0,12),instance)
  const start=await context.newPage()
  await start.goto(origin+'/#collaboration')
  const links=start.locator('.account-workspaces a')
  await links.first().waitFor()
  assert.equal(await links.count(),5)
  assert.equal(await start.getByText('西部调度员').count(),0)
  const open=async name=>{
    const [page]=await Promise.all([context.waitForEvent('page'),links.filter({hasText:name}).click()])
    return page
  }
  const page=await open('产业中心端')
  await page.waitForURL('**/ims/#batches')
  const center=new URL(page.url()).origin
  state=await api('state',undefined,200,center)
  assert.equal(state.current.account,'demo08')
  assert.equal(state.data.batches.find(b=>b.id===west.id).canDispatch,true)
  assert.ok(!state.data.batches.find(b=>b.id===east.id).canDispatch)
  await api('models/dispatch?manual=true&ids='+east.id,undefined,404,center)
  await act('assign',{plate:'粤S·T0008'},center,east.id,403)
  await act('assign',{plate:'粤S·T0001'},center,west.id,403)
  await act('collect',{kind:'monitor',source:'SIM',recordId:west.id,at:'2026-01-01T10:00:00',
    levelPct:60,calibratedUntil:'2029-01-01',online:true},center)
  assert.deepEqual(state.data.batches.find(b=>b.id===west.id).evidence.preflight,[])
  await page.reload()
  await page.locator('.lookup input[type=search]').first().fill(west.id)
  const row=page.locator('tbody tr').filter({hasText:west.id})
  assert.equal(await row.getByRole('button',{name:'派车',exact:true}).count(),1)
  await row.getByRole('button',{name:'派车',exact:true}).click()
  const option=page.locator('.lg-candidate').filter({hasText:'粤S·T0008'})
  await option.getByRole('button').first().click()
  const editor=page.locator('#editor')
  await editor.locator('[name=note]').fill('测试核对车辆和时段')
  const [result]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/v1/action')),editor.locator('[type=submit]').click()])
  const answer=await result.json()
  assert.equal(result.status(),200,answer.message)
  state=answer.data
  assert.equal(state.current.account,'demo08')
  const assigned=state.data.batches.find(b=>b.id===west.id)
  assert.equal(assigned.status,'已派车')
  assert.ok(assigned.events.some(e=>e.operatorAccount==='demo08'))
  const driver=await open('司机移动端')
  await driver.waitForURL('**/driver/')
  await driver.getByText(west.id,{exact:true}).first().waitFor()
  await driver.getByText('确认接单',{exact:true}).first().click()
  await driver.getByText('确认到达',{exact:true}).first().waitFor()
  assert.equal((await api('state',undefined,200,center)).data.batches.find(b=>b.id===west.id).driverNode,'接单')
  const personal=await api('state',undefined,200,new URL(driver.url()).origin)
  assert.ok(personal.data.batches.find(b=>b.id===west.id).events.every(e=>!e.operatorAccount))
  await api('account/login',{account:staff[0].account,password:staff[0].password})
  await api('account/update',{currentPassword:staff[0].password,password:randomUUID()})
  const revoked=await api('state',undefined,200,center)
  assert.equal(revoked.current.account,'demo08')
  assert.ok(revoked.data.batches.every(b=>!b.canDispatch))
  await api('models/dispatch?manual=true&ids='+west.id,undefined,403,center)
  console.log('五个协作窗口 · 产业中心监测与派车 · 跨中心任务、车辆拦截 · 两岗审计 · 司机移动端接单通过')
})
