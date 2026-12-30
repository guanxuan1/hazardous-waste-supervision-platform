// Run after building the backend. Start a private server and exercise only a new temporary database.
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
let browser, db
const dir = await mkdtemp(join(tmpdir(), 'waste-class-'))
const server = spawn(
  'java',
  [
    '-jar',
    'backend/waste-bootstrap/target/waste-bootstrap.jar',
    '--server.address=127.0.0.1',
    '--server.port=0',
    '--waste.portal=' + join(process.cwd(), 'frontend', 'dist'),
    '--waste.ims=' + join(process.cwd(), 'ims', 'dist'),
    '--waste.initial-dir=' + dir,
    '--waste.db=' + join(dir, 'demo.sqlite3'),
  ],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: '' } },
)
let logs = ''
server.stdout.on('data', (chunk) => {
  logs += chunk
})
server.stderr.on('data', (chunk) => {
  logs += chunk
})
try {
  for (let i = 0; i < 250 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port, logs)
  const base = 'http://127.0.0.1:' + port + '/api/v1/'
  const file = (await readdir(dir)).find((n) => n.startsWith('platform-') && n.endsWith('.txt'))
  const users = new Map(
    (await readFile(join(dir, file), 'utf8'))
      .trim()
      .split('\n')
      .slice(4)
      .map((line) => line.split('\t')),
  )
  browser = await chromium.launch({ channel: process.env.WASTE_BROWSER || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const account = 'demo00'
  async function login(account) {
    const response = await page.request.post(base + 'account/login', {
      data: { account, password: users.get(account) },
    })
    assert.equal(response.status(), 200)
    return (await response.json()).data.user
  }
  const actor = await login(account)
  assert.equal(actor.role, '演示管理员')
  const url = 'http://127.0.0.1:' + port + '/ims/#cockpit/screen'
  const ui = (s) => page.locator(s)
  const field = (name) => page.getByLabel(name, { exact: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(10000)
  const read = async () => (await (await page.request.get(base + 'state')).json()).data
  const root=url.split('#')[0]+'#'
  const home=ui('.fleet-shell[data-page=workbench]:visible .workbench')
  const gov=ui('.fleet-shell[data-page=governance]:visible .gov.ledger')
  const goto=async hash=>{
    await page.goto(root+hash)
    if(hash==='workbench') return home.locator('.wb-queue').waitFor()
    const key=hash.split('/')[1]
    if(/^(PC|YW)-/.test(key)) await gov.locator('.gov-task[open]').filter({hasText:key}).waitFor()
    else await gov.locator('a[aria-current="page"][href="#'+hash+'"]').first().waitFor()
  }
  const output=process.env.WASTE_CHECK_OUTPUT
  if(output) await mkdir(output,{recursive:true})
  const snapshot=async file=>{if(output)await page.screenshot({path:join(output,file+'.png')})}
  let state=await read()
  const send=async (action,key,id,fields,expected=200)=>{
    const res=await page.request.post(base+'action',{data:{version:state.version,action,key,id,fields,role:actor.role,account}})
    const json=await res.json()
    assert.equal(res.status(),expected,action+' · '+json.message)
    if(expected===200)state=json.data
  }
  const policy=state.matrix.find(r=>r.objectClass==='液态危险废物')
  const source=state.data.batches.find(r=>r.code==='900-403-06'&&r.status==='已处置')
  assert.ok(source)
  const zone=source.zone
  await send('publishMatrix','rules','',{...policy,zone,level:'高风险',note:'试点审核样表',hours:48})
  const version='R'+state.version
  const rule=state.data.rules.find(r=>r.policy?.version===version)
  await send('save','rules',rule.id,{value:15},409)
  // Eight imported historical test rows. Only the private database created above can be used.
  // Missing documents must stay visible, even when new writes would have been stopped earlier.
  db=new DatabaseSync(join(dir,'demo.sqlite3'))
  const ids=Array.from({length:8},(_,i)=>'PC-TEST-00'+(i+1))
  const insert=db.prepare("INSERT INTO records(kind,id,position,body) VALUES('batches',?,?,?)")
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const image={purpose:'现场影像',name:'site.png',dataURL:png}
  const fileProof={purpose:'处置凭证',name:'receipt.png',dataURL:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}
  for(const [i,id] of ids.entries()){
    const row={id,company:source.company,zone,name:source.name,waste:source.waste,site:source.site,code:source.code,
      storage:source.storage,plate:source.plate,destination:source.destination,driver:source.driver,date:source.date,
      status:'已处置',amount:1,handover:1,received:1,disposed:1,disposedAt:'2026-01-01 09:00:00',task:id+'-T',
      receipt:id+'-R',manifest:id+'-M',manifestWeight:1,manifestStatus:i===5?'办理中':'已确认',
      slot:'2026-12-17 09:00–12:00',events:[],files:[],observations:[]}
    for(const kind of ['monitor','scale','flow','level','gps','duration']){
      if(i===3&&kind==='scale')continue
      row.observations.push({kind,quality:'有效',source:kind,recordId:id+kind,at:'2026-01-01T08:00:00',task:row.task,
        calibratedUntil:'2029-01-01',stable:true,online:true,postureOk:true,pumpInterrupted:false,tonnes:1,
        uncertaintyT:0.01,uncertaintyBasis:'测试标定',minutes:10,drift:false})
    }
    for(const party of ['企业经办人','驾驶员','处置员'])row.observations.push({kind:'confirm',party,
      receipt:row.receipt,manifest:row.manifest,manifestRevision:0})
    insert.run(id,10000+i,JSON.stringify(row))
  }
  state=await read()
  const entry=id=>state.data.batches.find(r=>r.id===id)
  for(const [i,id] of ids.entries()){
    const r=entry(id)
    await send('classify','batches',id,{objectClass:policy.objectClass,route:policy.route,note:'测试依据'})
    assert.equal(entry(id).policy.version,version)
    await send('verifyPermit','batches',id,{destination:r.destination,scope:r.code,expiry:'2029-01-01',note:'测试许可'})
    if(i!==4)await send('upload','batches',id,image)
    if(i!==6)await send('upload','batches',id,fileProof)
    if(i===7)await send('save','alerts','',{batch:id,company:r.company,reason:'核对接收证据',type:'现场异常',level:'中风险'})
    if(i>=3)await send('reconcile','batches',id,{note:'拒绝未闭环'},409)
  }
  await send('publishMatrix','rules','',{...policy,zone,hours:36,note:'时限调整测试'})
  assert.equal(entry(ids[0]).policy.hours,48)
  const eligible=()=>ids.filter(id=>entry(id).evidence.closed)
  assert.deepEqual(eligible(),ids.slice(0,3))
  function compareSql(){
    const list=db.prepare(`SELECT id,json_extract(body,'$.disposed') qty FROM records a
      WHERE kind='batches' AND id LIKE 'PC-TEST-%'
      AND json_extract(body,'$.manifestStatus')='已确认'
      AND EXISTS (SELECT 1 FROM json_each(a.body,'$.observations') WHERE json_extract(value,'$.kind')='scale')
      AND EXISTS (SELECT 1 FROM json_each(a.body,'$.files') WHERE json_extract(value,'$.purpose')='现场影像')
      AND EXISTS (SELECT 1 FROM json_each(a.body,'$.files') WHERE json_extract(value,'$.purpose')='处置凭证')
      AND NOT EXISTS (SELECT 1 FROM records g WHERE g.kind='alerts' AND json_extract(g.body,'$.batch')=a.id
        AND json_extract(g.body,'$.status')!='已办结') ORDER BY id`).all()
    assert.deepEqual(list.map(r=>r.id),eligible())
    assert.equal(list.reduce((s,r)=>s+r.qty,0),eligible().length)
  }
  compareSql()
  await goto('workbench')
  assert.equal(await home.getAttribute('data-end'),'产业中心端')
  assert.equal(await page.locator('nav[aria-label="业务端口"],.ports').count(),0)
  await home.locator('a[href="#governance/matrix"]').waitFor()
  await home.getByLabel('查询批次').fill(ids[4])
  await home.locator('.wb-current').filter({hasText:ids[4]}).waitFor()
  assert.equal(await home.locator('.wb-readings').getByText('交接 − 签收').count(),1)
  await snapshot('01-workbench')
  await goto('governance/bills')
  await field('搜索任务').fill('PC-TEST')
  assert.equal(await gov.locator('.gov-task').count(),8)
  assert.match(await gov.innerText(),/3 笔 \/ 3.000 吨/)
  await snapshot('02-audit')
  const download=page.waitForEvent('download')
  await gov.getByText('导出有效清单').click()
  const exportData=await readFile(await (await download).path(),'utf8')
  for(const [i,id] of ids.entries())assert.equal(exportData.includes(id),i<3)
  await goto('governance/'+ids[4])
  await gov.getByText('上传现场影像').click()
  await ui('#editor [name=attachment]').setInputFiles({name:image.name,mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')})
  await ui('#editor textarea').fill('补回现场影像')
  const save=async()=>{
    const response=page.waitForResponse(base+'action',{timeout:6000})
    await ui('#editor button[type=submit]').click()
    const res=await response
    const json=await res.json()
    assert.equal(res.status(),200,json.message)
    await ui('#editor').waitFor({state:'hidden'})
    state=json.data
  }
  await save()
  compareSql()
  assert.equal(eligible().length,4)
  await send('upload','batches',ids[4],image,409)
  await goto('governance/eligible')
  await field('搜索任务').fill('PC-TEST')
  assert.match(await gov.innerText(),/4 笔 \/ 4.000 吨/)
  await snapshot('02-recovered')
  await goto('governance/'+ids[0])
  for (const label of ['发起对账','确认对账']) {
    await gov.getByRole('button',{name:label,exact:true}).click()
    await ui('#editor textarea').fill(label+'数量核对')
    await save()
  }
  assert.equal(entry(ids[0]).billing,'已确认')
  assert.equal(entry(ids[0]).billHistory.length,2)
  await goto('governance/metrics')
  await ui('.gov-kpis').waitFor()
  assert.equal(await ui('.gov-kpis button').count(),7)
  if(output) await wait(2800)
  await snapshot('03-kpis')
  for(const b of await ui('.gov-kpis button').all())await b.click()
  await page.setViewportSize({width:390,height:844})
  await goto('governance/matrix')
  await ui('.gov-policies').waitFor()
  assert.ok(await ui('.gov-policies article').count()>=7)
  await snapshot('04-mobile')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  await goto('governance/PC-2612-082')
  await gov.getByText('核查定性').press('Enter')
  await ui('#editor [name=objectClass]').selectOption('实验室废液')
  await ui('#editor textarea').fill('试点报告核对')
  await save()
  assert.equal(entry('PC-2612-082').policy.route,'液态危险废物')
  await goto('governance/matrix')
  await page.setViewportSize({width:1366,height:840})
  const profiles=[]
  for (const [accountId,end,required] of [
    ['demo01','产废企业端','a[href="#approval"]'],
    ['demo05','处置企业端','a[href="#receive"]'],
    ['demo06','环境分局端','a[href="#review"]'],
    ['demo08','产业中心端','a[href="#governance/metrics"]'],
    ['demo04','处置企业端','a[href="#cockpit/screen?view=driver"]'],
    ['demo02','环境分局端','[data-water-action=registration]'],
    ['demo03','产业中心端','a[href="#governance/decisions"]'],
  ]){
    const current=await login(accountId)
    // API sign-in shares cookies with the page. Reload the shell before following its home shortcut.
    await page.reload()
    const top=ui('header.top[data-end="'+end+'"]')
    await top.locator('a.deskHome').click()
    await home.locator('.wb-queue').waitFor()
    assert.equal(await home.getAttribute('data-end'),end)
    assert.ok((await home.locator('.wb-account').innerText()).includes(current.role))
    assert.equal(await page.locator('nav[aria-label="业务端口"],.ports').count(),0)
    const registration = home.locator('[data-water-action=registration]')
    assert.equal(await registration.count(),Number(['产业中心端','环境分局端'].includes(end)))
    if(await registration.count()) assert.equal(await registration.isEnabled(),accountId==='demo02')
    assert.equal(await home.locator('a[href="#governance/matrix"]').count(),Number(end==='产业中心端'))
    await home.locator(required).first().waitFor()
    if(accountId==='demo04'){
      assert.equal(await home.locator('.wb-shortcuts a[href="#governance/bills"],.wb-shortcuts a[href="#receive"]').count(),2)
      assert.equal(await home.locator('[data-water-action=filing]').count(),0)
      assert.deepEqual(await home.locator('.wb-shortcuts [data-water-action]').evaluateAll(nodes=>nodes.map(n=>n.dataset.waterAction).sort()),['agreement','annual','manifest','outlet','pickup'])
    }
    if(accountId==='demo01'){
      await home.locator('[data-water-action=inbox]').click()
      await ui('dialog.water-hub[open] .water-inbox').waitFor()
      assert.equal(new URL(page.url()).hash,'#workbench')
      await page.keyboard.press('Escape')
      await ui('dialog.water-hub[open]').waitFor({state:'hidden'})
      await page.setViewportSize({width:390,height:844})
      assert.ok(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await snapshot('05-enterprise-mobile')
      await page.setViewportSize({width:1366,height:840})
    }
    await snapshot('06-home-'+current.role)
    profiles.push({
      role:current.role, end,
      menus:await top.locator('.moduleNav a').allTextContents(),
      shortcuts:await home.locator('.wb-shortcuts').innerText(),
    })
    if(accountId==='demo04'){
      const proof=home.locator('[data-work-id]').filter({hasText:'上传现场影像'}).first()
      await proof.waitFor()
      const id=await proof.getAttribute('data-work-id')
      await proof.locator('button').click()
      await gov.locator('.gov-task[open]').filter({hasText:id}).waitFor()
      assert.equal(await gov.locator('a[href="#governance/bills"]').count(),1)
      assert.equal(await gov.getByRole('button',{name:'发起对账'}).count(),0)
      assert.equal(await gov.getByRole('button',{name:'上传现场影像'}).count(),1)
      await snapshot('07-driver-evidence')
      await top.locator('a.deskHome').click()
      await home.locator('.wb-queue').waitFor()
    }
    if(end==='产业中心端') {
      const sample=(await read()).data.companies
      assert.ok(sample.length>0 && sample.every(r=>Array.isArray(r.archiveMissing)))
      if (accountId==='demo08') assert.ok(sample.every(r=>!r.phone && !r.contact && !r.address))
    }
    if(accountId==='demo06'){
      const scoped=await read()
      assert.deepEqual(new Set(scoped.data.batches.map(r=>r.zone)),new Set(["东部园区","西部园区","北部园区"]))
    }
  }
  for(const profile of profiles) {
    const peer=profiles.find(r=>r.end===profile.end)
    assert.deepEqual(profile.menus,peer.menus)
    assert.equal(profile.shortcuts,peer.shortcuts)
  }
  assert.deepEqual(errors,[])
  if(output) await writeFile(join(output,'核验结果.json'),JSON.stringify({
    testedAt:new Date().toISOString(),temporary:true,profiles,browserErrors:errors,
    checks:['原页面四端切换已移除','账号对应菜单及工作台','分局全市可见','同端菜单一致，驾驶员可补证、无权发起对账',
      '批次检索和计量','企业收件箱原位办理','390 像素首页不横向溢出','矩阵版本冻结及 15 节点校验',
      '8 笔单据补证前 3 吨、补证后 4 吨，SQL 独立复算','重复补证拦截和对账确认','CSV 及七项指标'],
  },null,2))
  console.log('通过四端登录、全市可见、矩阵版本冻结、15 节点校验、8 批 3 吨 → 补证 4 吨、重复拦截、SQL 复算、CSV、七指标和移动端核查')
} catch (err) {
  console.error(err)
  if(browser)console.error((await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(0,400))
  process.exitCode=1
} finally {
  db?.close()
  await browser?.close()
  if (server.exitCode == null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
