// Run from the repository root after building the backend. All accounts and data remain in a disposable database.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { dirname, delimiter, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const jar = process.env.WASTE_TEST_JAR || 'backend/waste-bootstrap/target/waste-bootstrap.jar'
const seed = JSON.parse(await readFile('backend/waste-regulation/src/main/resources/demo/state.json', 'utf8'))
const producer = seed.companies.find((c) => c.id === 'QY-2612-002')
const center = seed.companies.find((c) => c.id === 'QY-2612-013')
const company = producer.name
const destination = center.name
const dir = await mkdtemp(join(tmpdir(), 'water-requests-'))
const server = spawn('java', ['-jar', jar, '--server.port=0', '--server.address=127.0.0.1',
  '--waste.initial-dir=' + dir, '--waste.db=' + join(dir, 'water.sqlite3')],
  { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'park' } })
let logs = ''
server.stdout.on('data', (chunk) => { logs += chunk })
server.stderr.on('data', (chunk) => { logs += chunk })
try {
  // Use the same compiler output as the selected backend build. No database clock changes.
  const classes = join(dirname(jar).replace('waste-bootstrap','waste-regulation'), 'classes')
  execFileSync('javac', ['-encoding','UTF-8','-cp',classes,'-d',dir,
    'scripts/fixtures/WaterInboxCalendar.java'])
  execFileSync('java', ['-cp',dir+delimiter+classes,'cn.waste.regulation.domain.WaterInboxCalendar'], {stdio:'inherit'})
  for (let i = 0; i < 350 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
    await wait(100)
  const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port, 'temporary server did not start')
  const base = 'http://127.0.0.1:' + port + '/api/v1/'
  const file = (await readdir(dir)).find((n) => n.startsWith('platform-') && n.endsWith('.txt'))
  const users = new Map((await readFile(join(dir, file), 'utf8')).trim().split('\n').slice(4).map((s) => s.split('\t')))
  const sessions = new Map()
  let calls = 0
  async function login(alias, key) {
    calls++
    const account = typeof key === 'string' ? key : key.name
    const password = typeof key === 'string' ? users.get(key) : key.phone
    const res = await fetch(base + 'account/login', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ account, password })})
    assert.equal(res.status, 200, alias + ' login')
    sessions.set(alias, res.headers.get('set-cookie').split(';')[0])
  }
  await login('enterprise', 'demo01')
  await login('west', 'demo10')
  await login('east', 'demo02')
  await login('other', seed.companies[0])
  await login('receiver', center)
  await login('outsider', 'demo05')
  await login('driver', 'demo04')
  await login('city', 'demo03')

  const headers = (as) => ({'Content-Type':'application/json', Cookie:sessions.get(as)})
  async function request(as, path, body, expected = 200) {
    calls++
    const res = await fetch(base + path, {method:body?'POST':'GET',headers:headers(as),body:JSON.stringify(body)})
    const json = await res.json()
    assert.equal(res.status, expected, [as,path,body?.action,body?.id,json.message].join(' '))
    return json.data
  }
  async function checkFile(as, fileId, status) {
    calls++
    const res = await fetch(base + 'file/' + fileId, {headers: headers(as)})
    assert.equal(res.status, status, as + ' file')
    await res.arrayBuffer()
  }
  // A second real driver from the same center, deliberately not assigned to either pickup.
  const spare=seed.people.find((p)=>p.role==='驾驶员' && p.company===destination && p.name==='陈栋')
  const newPassword=randomUUID()
  await request('receiver','account/update',{currentPassword:center.phone,password:newPassword})
  await login('receiver',{name:center.name,phone:newPassword})
  const staffPassword=randomUUID()
  await request('receiver','account/employees',{account:'unassigned',name:spare.name,role:'驾驶员',
    phone:spare.phone,password:staffPassword})
  await login('unassigned',{name:'unassigned',phone:staffPassword})
  const dispatchPassword=randomUUID()
  await request('receiver','account/employees',{account:'center-dispatch',name:'中心调度测试',role:'调度员',
    phone:'13900000021',password:dispatchPassword})
  await login('dispatcher',{name:'center-dispatch',phone:dispatchPassword})
  const row = async (as,id) => (await request(as,'state')).data.dossiers.find((r) => r.id === id)
  let {version} = await request('enterprise', 'state')
  async function act(as,action,id,fields = {},expected = 200,revision = version) {
    const state = await request(as, 'action', {key:'dossiers',action,id,fields,version:revision},expected)
    if (expected !== 200) {
      assert.equal((await request(as,'state')).version,version)
      return
    }
    assert.equal(state.version, ++version)
    return id ? state.data.dossiers.find((r) => r.id === id) : state.data.dossiers[0]
  }
  const save = (fields,id = '',expected = 200) => act('enterprise','save',id,{company,...fields},expected)
  const submit = (id,status) => act('enterprise','submit',id,{},status)
  const upload = (id,purpose,as = 'enterprise',expected = 200) =>
    act(as,'upload',id,{purpose, name:purpose+'.pdf',
      dataURL:'data:application/pdf;base64,'+Buffer.from('%PDF-1.4\n% '+purpose+'\n%%EOF').toString('base64')},expected)
  const waterType = '清洗废水'
  const profile = {kind:'filing', legalPerson:'样本法人', creditCode:'91441900TEST000001', phone:producer.phone,
    address:'样本路1号', street:'样本街道', contact:'样本联系人', process:'清洗', permit:'模拟环评字001',
    procedures:['有环评批复与明确转移水量的'], waterTypes:[{waterType,limit:100},{waterType:'漂洗废水',limit:80}]}
  await save({...profile, company:seed.companies[0].name},'',403)
  const temp = await save({...profile, procedures:['有环评批复无明确转移水量的']})
  assert.equal(temp.dailyLimit,3)
  assert.equal(temp.limit,null)
  await act('enterprise','delete',temp.id)
  assert.ok(!(await row('enterprise',temp.id)))
  const {id:filing} = await save({...profile,zone:'东部园区',status:'通过审核',effective:true})
  assert.equal((await row('enterprise',filing)).zone,'西部园区')
  assert.ok(!(await row('west',filing)))
  await submit(filing,400)
  await upload(filing,'营业执照')
  await upload(filing,'环评批复')
  const first = await submit(filing)
  assert.equal(first.dueDay,'2026-12-24')
  assert.equal(first.status,'审核中')
  assert.equal(first.submission,1)
  assert.equal((await row('west',filing)).mine,true)
  assert.ok(!(await row('east',filing)))
  assert.ok(!(await row('other',filing)))
  await act('other','withdraw',filing,{},403)
  await act('east','approve',filing,{},403)
  await act('west','approve',filing,{},409,version-1)
  await upload(filing,'其他佐证','enterprise',409)
  const original=first.files[0].id
  await checkFile('west',original,200)
  await checkFile('east',original,404)
  await checkFile('other',original,404)
  await act('west','reject',filing,{},400)
  const back = await act('west','reject',filing,{returnItems:'营业执照',note:'请补齐清晰扫描件'})
  assert.equal(back.status,'退回修改')
  assert.equal(back.returnItems,'营业执照')
  await act('enterprise','deleteFile',filing,{fileId:original})
  await save(profile,filing)
  await submit(filing,400)
  await upload(filing,'营业执照')
  const corrected = await submit(filing)
  assert.equal(corrected.submissions.length,2)
  assert.equal(corrected.submissions[0].files[0].id,original)
  await checkFile('west',original,200)
  await act('west','approve',filing)
  const updated = await save({...profile,kind:'change',parent:filing,note:'更新地址',address:'样本路2号'})
  await upload(updated.id,'营业执照')
  await upload(updated.id,'环评批复')
  await submit(updated.id)
  assert.ok((await row('enterprise',filing)).effective)
  assert.equal((await act('west','approve',updated.id)).profileVersion,2)
  assert.equal((await row('enterprise',filing)).effective,false)
  console.log('报备、退回补正、旧版附件、变更、辖区隔离及并发校验通过', filing, updated.id)

  const contract = {kind:'agreement',destination,contractType:'年度合同',reference:'TEST-HT-01',
    signedDay:'2026-01-01',start:'2026-01-01',expiry:'2027-01-01',items:[{waterType,contractAmount:100.0001}]}
  await save({...contract,items:[{waterType,contractAmount:'100.00001'}]},'',400)
  const agreement = (await save(contract)).id
  await upload(agreement,'转移合同')
  await submit(agreement,400)
  await save({...contract,explanation:'试验扩产，提交证明'},agreement)
  await submit(agreement,400)
  await upload(agreement,'超量证明')
  assert.equal((await submit(agreement)).contractAmount,100.0001)
  assert.equal((await row('receiver',agreement)).mine,true)
  assert.ok(!(await row('outsider',agreement)))
  await act('outsider','approve',agreement,{},403)
  await act('enterprise','withdraw',agreement)
  assert.ok(!(await row('receiver',agreement)))
  await submit(agreement)
  await act('receiver','approve',agreement)
  const expired = await save({...contract,reference:'HIST-01',historical:true,signedDay:'2021-05-31',
    start:'2021-05-31',expiry:'2021-12-31',items:[{waterType,contractAmount:80}]})
  await upload(expired.id,'转移合同')
  await submit(expired.id)
  assert.equal((await act('receiver','approve',expired.id)).status,'合同已到期')
  await save({kind:'annual',parent:expired.id,year:'2021',amount:1,waterType},'',400)
  const boundary = await save({...contract,reference:'HIST-02',historical:true,signedDay:'2021-06-01',
    start:'2021-06-01',items:[{waterType,contractAmount:60}]})
  await upload(boundary.id,'转移合同')
  await submit(boundary.id,400)
  await save({...contract,reference:'HIST-02',historical:true,signedDay:'2021-05-30',
    start:'2021-05-31',items:[{waterType,contractAmount:60}]},boundary.id)
  await submit(boundary.id)
  assert.equal((await act('receiver','approve',boundary.id)).status,'合同有效')
  const annual = (await save({kind:'annual',parent:agreement,year:'2026',waterType,amount:90,historical:true,
    pollutants:'COD',limit:9999,destination:'其他单位'})).id
  await submit(annual,400)
  await upload(annual,'已审核申报表')
  const plan = await submit(annual)
  assert.equal(plan.dueDay,'2026-12-24')
  assert.equal(plan.destination,destination)
  assert.equal(plan.limit,100)
  await act('west','approve',annual)
  console.log('合同超量 100.0001、历史分界、过期拦截、存量计划原件和 5 工作日时限通过',agreement,expired.id,boundary.id,annual)

  const quality = (await save({kind:'quality',year:'2026',day:'2026-12-01',lab:'演示检测机构',
    reference:'TEST-JC-01',cma:true,indicators:[{indicator:'COD',reading:12,unit:'mg/L'},
      {indicator:'总氮',reading:2.14,unit:'mg/L'},{indicator:'总磷',unit:'mg/L'}]})).id
  await submit(quality,400)
  await upload(quality,'检测报告')
  await submit(quality)
  const report=await row('west',quality)
  assert.equal(report.indicators[1].reading,2.14)
  assert.equal(report.indicators[1].unit,'mg/L')
  assert.equal(report.indicators[2].reading,null)
  await act('west','approve',quality,{},400)
  assert.equal((await act('west','approve',quality,{cmaChecked:true})).status,'已备案')
  console.log('检测多指标、未测留空、审批端读数 2.14 mg/L 和 CMA 核对通过',quality)

  const day='2026-12-17'
  const appointment = {kind:'pickup', parent:annual,waterType,day,slot:'上午',amount:5,precautions:'样本注意事项',
    objectClass:'零散工业废水',certainty:'申请核定',declarationBasis:'核对样本报告'}
  const pickup = (await save(appointment)).id
  await submit(pickup,409)
  await act('enterprise','requestCheck',pickup)
  assert.equal((await row('west',pickup)).mine,true)
  assert.ok(!(await row('receiver',pickup)))
  await act('west','classify',pickup,{objectClass:'零散工业废水',route:'零散工业废水',note:'已核对模拟报告'})
  const permit={destination,scope:waterType,expiry:'2029-01-01',note:'样本许可'}
  await act('west','verifyPermit',pickup,{...permit,expiry:'2026-12-16'},409)
  await act('west','verifyPermit',pickup,permit)
  assert.equal((await row('enterprise',pickup)).taskLabel,'提交拉水申请')
  const task = await submit(pickup)
  assert.equal(task.dueDay,'2026-12-22')
  assert.equal(task.transferDueDay,'2026-12-24')
  await act('enterprise','remind',pickup,{note:'请尽快安排收水'})
  assert.equal((await row('receiver',pickup)).reminderCount,1)
  const schedule={workDay:day,workSlot:'上午'}
  assert.equal((await row('dispatcher',pickup)).mine,true)
  assert.equal((await row('city',pickup)).mine,false)
  await act('city','reply',pickup,schedule,403)
  await act('outsider','reply',pickup,schedule,403)
  await act('dispatcher','reject',pickup,{note:'越权退回'},403)
  await act('dispatcher','reply',pickup,schedule)
  const vehicles=(await request('dispatcher','state')).data.vehicles
  const vehicle=vehicles.find(v=>v.driver==='王磊' && v.status==='在线')
  const assignment={carrier:destination,plate:vehicle.plate,driver:vehicle.driver,licence:'DG-001',note:'模拟派车'}
  await act('city','approve',pickup,assignment,403)
  await act('dispatcher','approve',pickup,{...assignment,carrier:'外部单位'},403)
  await act('dispatcher','approve',pickup,{...assignment,driver:spare.name},409)
  const assigned = await act('dispatcher','approve',pickup,assignment)
  assert.equal(assigned.manifestNo,'LS-'+pickup)
  assert.equal(assigned.pickupStage,'待接单')
  assert.equal(assigned.pickupFlowVersion,2)
  const driverTask=await row('driver',pickup)
  assert.equal(driverTask.mine,true)
  assert.equal(driverTask.taskLabel,'确认接单')
  const actual = {actualDay:day,actualType:waterType,actual:4.8,sourceLabel:'演示磅单'}
  assert.ok(!(await row('unassigned',pickup)))
  await act('unassigned','collect',pickup,actual,403)
  await act('receiver','collect',pickup,actual,403)
  await act('driver','collect',pickup,actual,409)
  const photo={purpose:'现场影像',name:'site.png',
    dataURL:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
  await act('unassigned','acceptPickup',pickup,{},403)
  await act('receiver','acceptPickup',pickup,{},403)
  await act('driver','arrivePickup',pickup,{},409)
  await act('driver','upload',pickup,photo,409)
  const accepted=await act('driver','acceptPickup',pickup)
  assert.ok(accepted.acceptedAt)
  assert.equal(accepted.pickupStage,'已接单')
  assert.equal(accepted.taskLabel,'确认到达')
  await act('driver','acceptPickup',pickup,{},409)
  await act('driver','verifyPickup',pickup,actual,409)
  await act('driver','upload',pickup,photo,409)
  const arrived=await act('driver','arrivePickup',pickup)
  assert.ok(arrived.arrivedAt)
  assert.equal(arrived.pickupStage,'已到达')
  assert.equal(arrived.taskLabel,'核验类别与水量')
  await act('driver','arrivePickup',pickup,{},409)
  await act('driver','collect',pickup,actual,409)
  await act('driver','upload',pickup,photo,409)
  await act('receiver','upload',pickup,photo,403)
  for (const as of ['unassigned','receiver','dispatcher','enterprise','west'])
    await act(as,'verifyPickup',pickup,actual,403)
  await act('driver','verifyPickup',pickup,{...actual,actualType:undefined},400)
  await act('driver','verifyPickup',pickup,{...actual,actualType:'检测废水'},409)
  await act('driver','verifyPickup',pickup,{...actual,actual:4.8001},400)
  await act('driver','verifyPickup',pickup,{...actual,actual:0},400)
  await act('driver','verifyPickup',pickup,{...actual,sourceLabel:''},400)
  await act('driver','verifyPickup',pickup,actual,409,version-1)
  const verified=await act('driver','verifyPickup',pickup,{...actual,verifiedBy:'伪造账号',verifiedAt:'无效日期'})
  assert.equal(verified.pickupStage,'已核验')
  assert.equal(verified.status,'待转移')
  assert.equal(verified.taskLabel,'上传现场影像')
  assert.equal(verified.verifiedType,waterType)
  assert.equal(verified.verifiedAmount,4.8)
  assert.equal(verified.verifiedDay,day)
  assert.equal(verified.verifiedSource,'演示磅单')
  assert.equal(verified.verifiedBy,'—')
  assert.equal(verified.verifiedAt,verified.events.at(-1).time)
  assert.equal(verified.events.at(-1).action,'核验类别与水量')
  assert.equal(verified.collected,undefined)
  await act('driver','verifyPickup',pickup,actual,409)
  await act('driver','collect',pickup,{},409)
  const photographed=await act('driver','upload',pickup,photo)
  assert.equal(photographed.taskLabel,'确认收水')
  const sitePhoto=photographed.files[0].id
  await checkFile('driver',sitePhoto,200)
  for (const unrelated of ['unassigned','other','outsider','east']) await checkFile(unrelated,sitePhoto,404)
  await act('driver','collect',pickup,{...actual,actual:4.8001},400)
  await act('driver','collect',pickup,{...actual,actual:4.7},409)
  await act('driver','collect',pickup,{...actual,sourceLabel:'其他凭证号'},409)
  await act('driver','collect',pickup,{...actual,actualDay:'2026-12-16'},409)
  await act('driver','collect',pickup,{...actual,actualType:'检测废水'},409)
  const collected=await act('driver','collect',pickup)
  assert.equal(collected.collectType,waterType)
  assert.equal(collected.collected,verified.verifiedAmount)
  assert.equal(collected.collectDay,verified.verifiedDay)
  assert.equal(collected.collectSource,verified.verifiedSource)
  assert.equal(collected.pickupStage,'已收水')
  await act('driver','collect',pickup,actual,400)
  await act('dispatcher','receive',pickup,actual,403)
  await act('receiver','receive',pickup,{...actual,actualType:undefined},400)
  await act('receiver','receive',pickup,{...actual,actualType:'检测废水'},409)
  assert.equal((await act('receiver','receive',pickup,actual)).receiveType,waterType)
  await act('receiver','receive',pickup,actual,400)
  await act('receiver','waterReceipt',pickup,{disposed:4.8,receipt:'TEST-HZ-01',note:'演示处理依据'})
  await act('receiver','reconcile',pickup,{note:'样本对账'},409)
  await upload(pickup,'处置凭证','receiver')
  await act('receiver','reconcile',pickup,{note:'样本对账'})
  assert.equal((await row('enterprise',pickup)).taskLabel,'确认对账')
  const paid=await act('enterprise','settle',pickup,{note:'样本已核'})
  assert.equal(paid.billing,'已确认')
  assert.ok(paid.evidence.closed)
  assert.equal((await row('receiver',pickup)).billing,'已确认')
  await act('enterprise','settle',pickup,{note:'重复确认'},409)
  console.log('中心调度、驾驶员接单和到达、两次废水类别及实测 4.8 吨核对、回执与对账通过。已拦截越权、跳步、重复确认、类别不符、过期资质、缺影像和实测超精度',pickup)
  const difference=(await save({...appointment,amount:10})).id
  await act('enterprise','requestCheck',difference)
  await act('west','classify',difference,{objectClass:'零散工业废水',route:'零散工业废水',note:'模拟定性'})
  await act('west','verifyPermit',difference,permit)
  await submit(difference)
  await act('receiver','reply',difference,{workDay:day,workSlot:'上午'})
  await act('receiver','approve',difference,assignment)
  await act('driver','acceptPickup',difference)
  await act('driver','arrivePickup',difference)
  await act('driver','verifyPickup',difference,{...actual,actual:9.8})
  await act('driver','upload',difference,photo)
  await act('enterprise','cancel',agreement,{note:'测试在途注销'})
  await act('receiver','closeContract',agreement,{},409)
  await act('driver','collect',difference,{...actual,actual:9.8})
  await act('receiver','closeContract',agreement,{},409)
  await act('receiver','retain',agreement,{note:'尚有在途联单'})
  await act('receiver','receive',difference,{...actual,actual:9.6})
  const cases=(await request('enterprise','state')).data.alerts.filter(
    (a)=>a.source===difference && a.type==='收水联单量差')
  assert.equal(cases.length,1)
  assert.equal(cases[0].status,'待核查')
  assert.equal((await row('enterprise',difference)).evidence.closed,false)
  await act('receiver','reconcile',difference,{note:'量差未核'},409)
  console.log('在途注销拦截，预约 10 吨、收运 9.8 吨、接收 9.6 吨生成一张待核查工单且锁定对账',difference,cases[0].id)
  await act('enterprise','cancel',agreement,{note:'合同提前终止'})
  assert.equal((await act('receiver','closeContract',agreement)).status,'合同注销')
  await save({kind:'pickup',parent:annual,waterType,day},'',400)
  if (process.argv.includes('--extended')) {
    const planFields={kind:'annual',parent:boundary.id,year:'2026',amount:45,waterType,pollutants:'COD'}
    const normal=(await save(planFields)).id
    await submit(normal)
    await act('enterprise','withdraw',normal)
    assert.ok(!(await row('west',normal)))
    assert.equal((await submit(normal)).submission,2)
    await act('west','approve',normal)
    const duplicate=(await save(planFields)).id
    await submit(duplicate,409)
    await act('enterprise','delete',duplicate)
    const another=(await save({...appointment,parent:normal,day:'2027-01-01'})).id
    await act('enterprise','requestCheck',another,{},400)
    await save({...appointment,parent:normal},another)
    await act('enterprise','requestCheck',another)
    await act('enterprise','remind',another,{note:'仅催办属地审批岗'})
    assert.equal((await row('west',another)).reminderCount,1)
    assert.ok(!(await row('receiver',another)))
    await act('west','classify',another,{objectClass:'零散工业废水',route:'零散工业废水',note:'模拟定性'})
    await act('west','verifyPermit',another,permit)
    await act('enterprise','withdraw',another)
    assert.ok(!(await row('west',another)))
    await act('enterprise','requestCheck',another)
    assert.equal((await row('west',another)).taskLabel,'核查定性')
    await act('enterprise','withdraw',another)
    console.log('常规年度计划撤回重提、同年同合同防重、跨年度预约拦截、核查阶段催单及撤回重核通过')

    const sets=[
      ['有环评批复与明确转移水量的',['环评批复']],
      ['有环评批复无明确转移水量的',['环评批复']],
      ['有排污报告的',['排污报告']],
      ['属豁免项目的',['排污登记情况文件','排污证文件']],
      ['属污染防治措施项目的',['登记表备案情况文件']],
      ['临时转运企业',['排污登记情况文件','排污证文件']],
    ]
    const change={...profile,kind:'change',note:'演示手续变更',permitNo:'样本许可001',permitExpiry:'2027-01-01'}
    let parent=updated.id
    for (const ids of [[0,1],[1,2],[0,2],[3,5],[4,5]]) {
      const invalid=await save({...change,parent,procedures:ids.map((i)=>sets[i][0])})
      await submit(invalid.id,400)
      await act('enterprise','delete',invalid.id)
    }
    for (const ids of [[0],[1],[2],[3],[4],[5],[3,4]]) {
      const draft=await save({...change,parent,procedures:ids.map((i)=>sets[i][0])})
      const needed=['营业执照',...ids.flatMap((i)=>sets[i][1])]
      for (const material of needed) {
        await submit(draft.id,400)
        await upload(draft.id,material)
      }
      const sent=await submit(draft.id)
      if (ids.includes(1)) {
        assert.equal(sent.dailyLimit,3)
        assert.equal(sent.limit,null)
      }
      assert.equal((await row('enterprise',parent)).effective,true)
      const approved=await act('west','approve',draft.id)
      assert.equal((await row('enterprise',parent)).effective,false)
      parent=approved.id
    }
    assert.equal((await row('enterprise',parent)).profileVersion,9)
    assert.equal((await row('enterprise',agreement)).profileVersion,2)
    assert.equal((await row('enterprise',pickup)).profileVersion,2)
    console.log('六类环保手续、前三互斥、临时排他、豁免与防治措施并选、逐项缺件拦截通过。资料版本 9，历史合同和联单仍为版本 2')

    const monthly={kind:'monthly',period:'2026-12',opening:0,generated:14.6,closing:0,water:28.31,power:132.75}
    assert.equal((await save(monthly)).status,'已登记')
    await save(monthly,'',409)
    const outlet={kind:'outlet',company:destination,period:'2026-12',permit:'样本许可',method:'演示处理',outfall:'样本排口',
      opening:0,treated:14.4,discharged:14,reuse:0.2,loss:0.2,closing:0}
    assert.equal((await act('receiver','save','',outlet)).status,'已登记')
    await act('receiver','save','',outlet,409)
    console.log('企业储水能耗、处理中心排放按月防重通过。产生及收运 14.6 吨，接收及处理 14.4 吨，水电单列')
  }
  console.log(JSON.stringify({calls,version,filing,annual,quality,pickup,closed:paid.evidence.closed,billing:paid.billing}))
} finally {
  if (server.exitCode == null) {
    const done = once(server,'exit')
    server.kill()
    await done
  }
  await rm(dir,{recursive:true,force:true,maxRetries:6})
}
