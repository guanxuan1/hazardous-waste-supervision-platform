import { sitePng, sampleData } from './fixtures/registration-materials.mjs'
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
  ...(process.argv.includes('--browser') ? ['--waste.portal='+join(process.cwd(),'frontend/dist'),'--waste.ims='+join(process.cwd(),'ims/dist')] : []),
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

  let legacySample = false
  const headers = (as) => ({'Content-Type':'application/json', Cookie:sessions.get(as)})
  async function request(as, path, body, expected = 200) {
    calls++
    const url = !legacySample && (path === 'state' || path === 'action') ? path + '?d1=true' : path
    const res = await fetch(base + url, {method:body?'POST':'GET',headers:headers(as),body:JSON.stringify(body)})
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
  // The workspace and legacy readers share a version but expose different fields.
  const d1 = await request('city', 'state')
  const legacy = await request('city', 'state?d1=false')
  assert.equal(d1.version,legacy.version)
  assert.ok(legacy.data.batches.length > 0)
  for (const key of ['batches','wastes','reagents','contracts','reports','interfaces']) assert.deepEqual(d1.data[key],[])
  assert.ok(d1.data.vehicles.every(r=>!('codes' in r)))
  assert.ok(d1.data.sites.every(r=>!('code' in r) && !('reagentGroup' in r)))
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
      dataURL:sampleData(purpose)},expected)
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
  await act('east','approve',filing,{},409,version-1)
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
  await act('east','approve',filing,{},403)
  await act('west','approve',filing)
  const updated = await save({...profile,kind:'change',parent:filing,note:'更新地址',address:'样本路2号'})
  await upload(updated.id,'营业执照')
  await upload(updated.id,'环评批复')
  await submit(updated.id)
  assert.ok((await row('enterprise',filing)).effective)
  assert.equal((await act('west','approve',updated.id)).profileVersion,2)
  assert.equal((await row('enterprise',filing)).effective,false)
  console.log('报备、退回补正、旧版附件、变更、辖区隔离及并发校验通过', filing, updated.id)

  const publish={company:destination,templateTitle:'本中心委托合同',effectiveDay:'2026-12-01',terms:'按批核对交接数量'}
  await act('receiver','publishWaterTemplate','',publish)
  const visibleCenter=(await request('enterprise','state')).data.companies.find(t=>t.name===destination)
  assert.equal(visibleCenter.waterTemplate.terms,publish.terms)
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
  const issued=await row('enterprise',agreement)
  assert.equal(issued.contractTemplate.version,visibleCenter.waterTemplate.version)
  assert.equal((await row('west',agreement)).filingReceipt,'BA-'+issued.paperNo)
  await act('enterprise','retryWaterFiling',agreement)
  const refiled=(await request('west','state')).data.dossiers.filter(r=>r.filingReceipt===issued.filingReceipt)
  assert.equal(refiled.length,1)
  assert.equal(refiled[0].filedAt,issued.filedAt)
  await act('receiver','publishWaterTemplate','',{...publish,terms:'更新模板'})
  assert.equal((await row('enterprise',agreement)).contractTemplate.terms,publish.terms)
  const expired = await save({...contract,reference:'HIST-01',historical:true,signedDay:'2021-05-31',
    start:'2021-05-31',expiry:'2021-12-31',items:[{waterType,contractAmount:80}]})
  await act('enterprise','retryWaterFiling',expired.id,{},409)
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

  // Historical-only forms remain accessible to the legacy reader, never to the D-1 workbench.
  legacySample = true
  const quality = (await save({kind:'quality',year:'2026',day:'2026-12-01',lab:'演示检测机构',
    reference:'TEST-JC-01',cma:true,indicators:[{indicator:'COD',reading:12,limit:10,unit:'mg/L'},
      {indicator:'总氮',reading:2.14,unit:'mg/L'},{indicator:'总磷',unit:'mg/L'}]})).id
  await submit(quality,400)
  await upload(quality,'检测报告')
  await submit(quality)
  const report=await row('west',quality)
  assert.ok(report.reviewAlert)
  assert.match(report.reviewFlags,/COD 12 > 10/)
  assert.equal(report.indicators[1].reading,2.14)
  assert.equal(report.indicators[1].unit,'mg/L')
  assert.equal(report.indicators[2].reading,null)
  await act('west','approve',quality,{},400)
  assert.equal((await act('west','approve',quality,{cmaChecked:true})).status,'已备案')
  console.log('检测多指标、未测留空、审批端读数 2.14 mg/L 和 CMA 核对通过',quality)

  legacySample = false
  assert.ok(!(await row('west',quality)))
  const day='2026-12-17'
  const appointment = {kind:'pickup',parent:annual,waterType,day,slot:'08:00–12:00',amount:5}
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
  assert.ok(!task.manifestNo, '受理前仍是申请')
  assert.equal(task.dueDay,'2026-12-22')
  assert.equal(task.transferDueDay,'2026-12-24')
  await act('enterprise','remind',pickup,{note:'请尽快安排收水'})
  assert.equal((await row('receiver',pickup)).reminderCount,1)
  const schedule={workDay:day,workSlot:'13:00–16:00'}
  assert.equal((await row('dispatcher',pickup)).mine,false)
  assert.equal((await row('city',pickup)).mine,false)
  await act('city','reply',pickup,schedule,403)
  await act('outsider','reply',pickup,schedule,403)
  await act('dispatcher','reject',pickup,{note:'越权退回'},403)
  await act('dispatcher','reply',pickup,schedule,403)
  assert.equal((await act('receiver','reply',pickup,schedule)).status,'待确认时段')
  assert.equal((await act('enterprise','declineSlot',pickup)).status,'处理中心确认')
  await act('receiver','reply',pickup,schedule)
  assert.equal((await act('enterprise','confirmSlot',pickup)).status,'待调度')
  await act('enterprise','confirmSlot',pickup,{},409)
  assert.equal((await row('city',pickup)).mine,true)
  const vehicles=(await request('dispatcher','state')).data.vehicles
  const vehicle=vehicles.find(v=>v.driver==='王磊' && v.status==='在线')
  const assignment={plate:vehicle.plate}
  await act('city','approve',pickup,assignment,403)
  await act('dispatcher','dispatchPickup',pickup,assignment,403)
  await act('receiver','dispatchPickup',pickup,assignment,403)
  await act('city','dispatchPickup',pickup,{...assignment,driver:spare.name},409)
  const assigned = await act('city','dispatchPickup',pickup,assignment)
  assert.equal(assigned.volumeChecked,false)
  assert.equal(assigned.manifestNo,pickup)
  assert.equal(assigned.driver,vehicle.driver)
  assert.equal(assigned.pickupStage,'待接单')
  assert.equal(assigned.pickupFlowVersion,3)
  const driverTask=await row('driver',pickup)
  assert.equal(driverTask.mine,true)
  assert.equal(driverTask.taskLabel,'确认接单')
  const before = {plate:vehicle.plate,scaleId:'D1-01',weight:8,sourceLabel:'接水前磅单',calibration:'2027-01-01'}
  const actual = {actualDay:day,actualType:waterType,actual:4.8,sourceLabel:'演示磅单',note:'清洗次数减少',
    plate:vehicle.plate,scaleId:before.scaleId,afterWeight:12.8,driverOpinion:'现场核实无误'}
  const check = {actualType:waterType,scaleId:before.scaleId}
  const startStation=async (id,plate) => {
    await act('driver','checkSite',id,check)
    await act('driver','preWeigh',id,{...before,plate})
    await act('driver','startPumping',id)
  }
  assert.ok(!(await row('unassigned',pickup)))
  await act('unassigned','collect',pickup,actual,403)
  await act('receiver','collect',pickup,actual,403)
  await act('driver','collect',pickup,actual,409)
  const photo={purpose:'现场影像',name:'site.png',
    dataURL:sitePng}
  await act('unassigned','acceptPickup',pickup,{},403)
  await act('receiver','acceptPickup',pickup,{},403)
  await act('driver','arrivePickup',pickup,{},409)
  await act('driver','upload',pickup,photo,409)
  const accepted=await act('driver','acceptPickup',pickup)
  assert.ok(accepted.acceptedAt)
  assert.equal(accepted.pickupStage,'已接单')
  assert.equal(accepted.taskLabel,'确认到达')
  const anomaly={type:'路线偏离',day,time:'09:00',endTime:'09:10',trackId:'DG-TS-01',location:'站外路口',note:'临时绕行'}
  await act('driver','trackTransport',pickup,anomaly,403)
  const position={...anomaly,signal:'正常定位'}
  await act('driver','trackPosition',pickup,position,403)
  await act('city','trackTransport',pickup,anomaly,409)
  await act('city','trackPosition',pickup,{...position,trackId:'DG-GAP',signal:'轨迹缺段'})
  await act('city','trackTransport',pickup,{...anomaly,trackId:'DG-GAP'},409)
  await act('city','trackPosition',pickup,position)
  await act('city','trackPosition',pickup,position,409)
  const points=(await row('driver',pickup)).positionLog
  assert.equal(points.length,2)
  assert.equal(points[0].location,'')
  assert.equal(points[1].plate,vehicle.plate)
  assert.equal((await row('enterprise',pickup)).positionLog,undefined)
  await act('city','trackTransport',pickup,anomaly)
  const feedback={...anomaly,time:'09:05',dispatchId:accepted.dispatchId}
  await act('driver','reportTransport',pickup,feedback)
  await act('driver','reportTransport',pickup,feedback,409)
  await act('driver','reportTransport',pickup,{...feedback,time:'10:00',endTime:'10:05'})
  const incidents=(await request('city','state')).data.alerts.filter(a=>a.source===pickup && a.type===anomaly.type)
  assert.equal(incidents.length,2)
  assert.equal(incidents.find(a=>a.occurredAt.endsWith('09:00')).transportEvidence.length,2)
  for(const item of incidents) await act('city','reviewTransport',pickup,{incidentId:item.id,decision:'核实办结',note:'核实现场交通管制'})
  console.log('定位登记和司机上报按车次、类型、时间合并，两份证据保留，时段不重叠时分开核查')
  await act('driver','acceptPickup',pickup,{},409)
  await act('driver','verifyPickup',pickup,actual,409)
  await act('driver','upload',pickup,photo,409)
  const arrived=await act('driver','arrivePickup',pickup)
  assert.ok(arrived.arrivedAt)
  assert.equal(arrived.pickupStage,'已到达')
  assert.equal(arrived.taskLabel,'核验站点与类别')
  await act('driver','arrivePickup',pickup,{},409)
  await act('driver','collect',pickup,actual,409)
  await act('receiver','upload',pickup,photo,403)
  const mismatch=await act('driver','checkSite',pickup,{...check,actualType:'漂洗废水'})
  assert.ok(mismatch.siteMismatch)
  await act('driver','startPumping',pickup,{},409)
  await act('driver','checkSite',pickup,check)
  await act('driver','startPumping',pickup,{},409)
  for (const bad of [{scaleId:'秤号错误'},{plate:'其他车辆'},{calibration:'2026-12-16'}]) {
    const invalid=await act('driver','preWeigh',pickup,{...before,...bad})
    assert.ok(invalid.preWeighError)
    assert.ok(!invalid.preWeigh && !invalid.pumpingAt)
    await act('driver','startPumping',pickup,{},409)
  }
  const ready=await act('driver','preWeigh',pickup,before)
  assert.equal(ready.taskLabel,'开始接水')
  assert.ok(!ready.pumpingAt)
  await act('driver','verifyPickup',pickup,actual,409)
  await act('driver','startPumping',pickup)
  await act('driver','startPumping',pickup,{},409)
  const reading = {sourceKind:'管路流量',instrument:'L-01',reference:'流量-01',condition:'无清零或回流',
    startReading:10,endReading:14.8,fromTime:'09:30',toTime:'09:40',calibration:'2027-12-17',
    density:1000,densityBasis:'同类废水测定值'}
  const flow=await act('driver','meterReading',pickup,reading)
  assert.equal(flow.meterSummary.sources,1)
  await act('driver','meterReading',pickup,reading,409)
  const image=await act('driver','meterReading',pickup,{...reading,sourceKind:'仪表影像'})
  assert.equal(image.meterSummary.sources,1)
  const level={sourceKind:'视频液位',instrument:'TANK-1',reference:'液位1',tankSide:'供液罐',
    condition:'刻度清晰、液面稳定、姿态正常',startReading:60,endReading:36}
  const plain=await act('driver','meterReading',pickup,level)
  assert.equal(plain.meterReadings.at(-1).volume,undefined)
  const calibrated=await act('driver','meterReading',pickup,{...level,reference:'液位2',tankTable:'表1',fromVolume:12,toVolume:7.2})
  assert.equal(calibrated.meterReadings.at(-1).volume,4.8)
  assert.equal(calibrated.meterReadings.at(-1).tonnes,undefined)
  assert.equal(calibrated.meterSummary.sources,1)
  await act('driver','verifyPickup',pickup,{...actual,afterWeight:12.9},409)
  await act('driver','verifyPickup',pickup,{...actual,scaleId:'无效'},409)
  await act('driver','verifyPickup',pickup,{...actual,interference:true},409)
  await act('driver','verifyPickup',pickup,{...actual,driverOpinion:''},400)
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
  assert.equal(verified.events.at(-1).action,'登记实测量')
  assert.equal(verified.meterSummary.sources,2)
  assert.equal(verified.meterSummary.difference,0)
  console.log('接水前核验、补称、开始接水、主计量、液位标定与密度、独立来源比对通过')
  assert.equal(verified.collected,undefined)
  await act('driver','verifyPickup',pickup,actual,409)
  await act('driver','collect',pickup,{},409)
  const photographed=await act('driver','upload',pickup,photo)
  assert.equal(photographed.taskLabel,'认可实测量')
  assert.equal(photographed.siteDifference,-0.2)
  await act('driver','collect',pickup,{},409)
  await act('receiver','confirmHandover',pickup,{},403)
  await act('enterprise','confirmHandover',pickup,{collected:99})
  const sitePhoto=photographed.files[0].id
  await checkFile('driver',sitePhoto,200)
  await checkFile('east',sitePhoto,404)
  await checkFile('west',sitePhoto,200)
  for (const unrelated of ['unassigned','other','outsider']) await checkFile(unrelated,sitePhoto,404)
  await act('driver','collect',pickup,{...actual,actual:4.8001},400)
  await act('driver','collect',pickup,{...actual,actual:4.7},409)
  await act('driver','collect',pickup,{...actual,sourceLabel:'其他凭证号'},409)
  await act('driver','collect',pickup,{...actual,actualDay:'2026-12-16'},409)
  await act('driver','collect',pickup,{...actual,actualType:'检测废水'},409)
  const collected=await act('driver','collect',pickup,{driverBasis:'模拟交接凭据 001'})
  assert.equal(collected.collectType,waterType)
  assert.equal(collected.collected,verified.verifiedAmount)
  assert.equal(collected.collectDay,verified.verifiedDay)
  assert.equal(collected.collectSource,verified.verifiedSource)
  assert.equal(collected.pickupStage,'已收水')
  await act('driver','collect',pickup,actual,400)
  await act('dispatcher','receive',pickup,actual,403)
  await act('driver','factoryArrival',pickup,{},409)
  await act('driver','departPickup',pickup)
  await act('receiver','receive',pickup,{...actual,actualType:waterType},409)
  await act('driver','factoryArrival',pickup)
  await act('driver','factoryArrival',pickup,{},409)
  await act('receiver','receive',pickup,{...actual,actualType:'检测废水'},409)
  const receiptData={actualDay:day,actual:4.2,sourceLabel:'入场过磅编号001'}
  const signed=await act('receiver','receive',pickup,receiptData)
  assert.ok(signed.paperHistory.every(r=>!r.collectBy && !r.handoverBy))
  assert.equal(signed.paperHistory[0].collected,undefined)
  assert.equal(signed.collected,4.8)
  assert.equal(signed.received,4.2)
  assert.equal(signed.disposed,undefined)
  assert.equal(signed.filingReceipt,'BA-'+signed.manifestNo)
  await act('enterprise','confirmHandover',pickup,{},409)
  await act('receiver','receive',pickup,actual,409)
  const result={disposed:4.1,disposeDay:day,discharge:'未排放',destinationAfter:'厂内回用'}
  await act('receiver','waterReceipt',pickup,result,409)
  await act('receiver','startProcessing',pickup)
  await act('receiver','startProcessing',pickup,{},409)
  await act('receiver','waterReceipt',pickup,{...result,disposeDay:'2026-12-16'},400)
  const startedDraft=await act('receiver','waterReceipt',pickup,{disposeDay:day,discharge:'未排放'})
  assert.equal(startedDraft.processingDraft.discharge,'未排放')
  assert.equal(startedDraft.disposed,undefined)
  assert.equal(startedDraft.taskLabel,'继续填写处理结果')
  await act('receiver','saveAndIssueReceipt',pickup,{name:'处理记录.pdf',purpose:'处置凭证',dataURL:sampleData('处置凭证')},400)
  await act('receiver','waterReceipt',pickup,{disposed:3.9,destinationAfter:'厂内回用'})
  const draft=await act('receiver','waterReceipt',pickup,result)
  assert.equal(draft.receipt,undefined)
  assert.equal(draft.receiptDrafts.length,3)
  assert.ok(!draft.processingDraft)
  assert.equal(draft.receiptDrafts[1].discharge,'未排放')
  assert.equal(draft.receiptDrafts[0].receiveId,draft.receiptDrafts[1].receiveId)
  await act('receiver','reconcile',pickup,{note:'样本对账'},409)
  const issuedReceipt=await upload(pickup,'处置凭证','receiver')
  assert.ok(issuedReceipt.receipt)
  await act('receiver','waterReceipt',pickup,result,409)
  await act('receiver','reconcile',pickup)
  assert.equal((await row('enterprise',pickup)).taskLabel,'确认对账')
  await act('enterprise','disputeBill',pickup,{note:'申请复核称重凭证'})
  await act('enterprise','settle',pickup,{},409)
  await act('receiver','reviewBill',pickup,{note:'核实为本站实测量'})
  await act('receiver','reconcile',pickup)
  const paid=await act('enterprise','settle',pickup)
  assert.equal(paid.billing,'已确认')
  assert.equal(paid.billingAmount,4.8)
  assert.ok(paid.billHistory.every(line=>line.amount===4.8))
  assert.ok(paid.evidence.closed)
  assert.equal((await row('receiver',pickup)).billing,'已确认')
  await act('enterprise','settle',pickup,{note:'重复确认'},409)
  console.log('时段协商、跨岗派车、实测 4.8 吨、整车接收 4.2 吨、处理 4.1 吨及按站对账通过',pickup)
  const authorize=async amount=>{
    const id=(await save({...appointment,amount})).id
    await act('enterprise','requestCheck',id,{authorized:true})
    await act('west','classify',id,{objectClass:'零散工业废水',route:'零散工业废水',note:'模拟定性'})
    assert.equal((await act('west','verifyPermit',id,permit)).status,'处理中心确认')
    await submit(id,400)
    return id
  }
  const refused=await authorize(7)
  assert.equal((await act('receiver','reject',refused,{note:'本日不接收'})).status,'已拒收')
  const difference=await authorize(2)
  const second=await authorize(1.5)
  assert.equal((await act('receiver','reply',difference,{workDay:day,workSlot:appointment.slot})).status,'待调度')
  await act('receiver','approve',second)
  async function registerTruck(plate, availableFrom) {
    const fields={plate,driver:vehicle.driver,capacity:8,volume:'3.5',expiry:'2028-12-31',
      availableFrom,availableTo:'12:00',status:'在线'}
    const state=await request('city','action',{key:'vehicles',id:'',action:'save',version,fields})
    assert.equal(state.version,++version)
    return plate
  }
  const narrow=await registerTruck('粤A·9931X','09:00')
  const checked={plate:await registerTruck('粤A·9932X','08:00'),estimatedVolume:2,volumeSource:'演示罐体刻度记录'}
  await act('city','dispatchPickup',difference,{...checked,...assignment},409)
  await act('city','dispatchPickup',difference,{...checked,plate:narrow},409)
  await act('city','dispatchPickup',difference,{plate:checked.plate},400)
  await act('city','dispatchPickup',difference,{...checked,volumeSource:''},400)
  const firstStop=await act('city','dispatchPickup',difference,checked)
  assert.equal(firstStop.volumeChecked,true)
  await act('city','dispatchPickup',second,assignment,409)
  await act('city','dispatchPickup',second,checked,409)
  await act('city','dispatchPickup',second,{...checked,estimatedVolume:1.501,tripNo:firstStop.tripNo},409)
  const secondStop=await act('city','dispatchPickup',second,{...checked,estimatedVolume:1.5,tripNo:firstStop.tripNo})
  assert.equal(secondStop.estimatedVolume,1.5)
  assert.equal(secondStop.volumeSource,checked.volumeSource)
  assert.equal(secondStop.stopIndex,2)
  assert.equal(secondStop.tripNo,firstStop.tripNo)
  await act('driver','acceptPickup',second,{},409)
  await act('driver','acceptPickup',difference)
  await act('driver','arrivePickup',second,{},409)
  await act('driver','arrivePickup',difference)
  await startStation(difference,checked.plate)
  const aMeter={...actual,plate:checked.plate,actual:1.9,afterWeight:9.9}
  await act('driver','verifyPickup',difference,{...aMeter,note:''},400)
  await act('driver','verifyPickup',difference,aMeter)
  await act('driver','upload',difference,photo)
  const objection=await act('enterprise','disputeHandover',difference,{note:'现场有异议'})
  assert.ok(objection.handoverAlert)
  assert.equal((await request('city','state')).data.alerts.find(a=>a.id===objection.handoverAlert)?.handling,'产业中心')
  await act('enterprise','cancel',agreement,{note:'测试在途注销'})
  assert.equal((await row('receiver',agreement)).pendingPickups.length,2)
  await act('receiver','closeContract',agreement,{},409)
  await act('driver','collect',difference)
  await act('receiver','receive',difference,receiptData,409)
  await act('receiver','closeContract',agreement,{},409)
  await act('receiver','retain',agreement,{note:'尚有在途联单'})
  await act('driver','departPickup',difference)
  await act('driver','arrivePickup',second)
  await act('driver','upload',second,photo)
  await startStation(second,checked.plate)
  await act('driver','meterReading',second,{...reading,reference:'流量-02',endReading:11.9})
  const deviation=await act('driver','verifyPickup',second,{...actual,plate:checked.plate,afterWeight:9.5,actual:1.5})
  assert.equal(deviation.meterSummary.difference,0.4)
  assert.equal(deviation.meterReviewPending,true)
  await act('driver','reviewMetering',second,{adopted:1.5,note:'本人代核'},403)
  await act('west','reviewMetering',second,{adopted:1.7,note:'无对应来源'},400)
  await act('west','reviewMetering',second,{adopted:1.5,note:''},400)
  const resolved=await act('west','reviewMetering',second,{adopted:1.5,note:'已核对地磅原始票据与校准结果'})
  assert.equal(resolved.meterReview.adopted,1.5)
  assert.equal(resolved.meterReviewPending,false)
  assert.equal(resolved.meterReadings[0].tonnes,1.9)
  console.log('多源极差 0.4 吨，核查原始读数及标定，保留原始来源和采用依据')
  await act('enterprise','confirmHandover',second)
  await act('driver','collect',second)
  await act('driver','departPickup',second)
  const missing=await act('driver','factoryArrival',second,{manifestIds:[second,second,'YW-转出站点']})
  assert.equal(missing.transferIssues.length,3)
  await act('receiver','receive',difference,{...receiptData,manifestIds:[difference,second]},409)
  const matched=await act('receiver','matchTransfer',difference,{manifestIds:[difference,second]})
  assert.deepEqual(matched.transferIssues,[])
  await act('receiver','receive',difference,receiptData,409)
  await act('receiver','receive',difference,{...receiptData,manifestIds:[difference,difference]},409)
  await act('receiver','receive',difference,{...receiptData,manifestIds:[difference]},409)
  const grouped=await act('receiver','receive',difference,{...receiptData,actual:3.1,manifestIds:[difference,second]})
  await act('receiver','receive',second,receiptData,409)
  assert.equal(grouped.siteDifference,-0.1)
  assert.equal(grouped.receiveId,(await row('enterprise',second)).receiveId)
  await act('receiver','startProcessing',difference)
  const firstReceipt=await act('receiver','saveAndIssueReceipt',difference,{...result,disposed:3.0,
    name:'处理记录.pdf',purpose:'处置凭证',dataURL:sampleData('处置凭证')})
  const secondReceipt=await row('enterprise',second)
  assert.equal(firstReceipt.receipt,secondReceipt.receipt)
  assert.equal(secondReceipt.received,3.1)
  assert.equal(secondReceipt.billingAmount,1.5)
  assert.equal(firstReceipt.billingAmount,1.9)
  assert.ok(firstReceipt.receipt)
  const cases=(await request('enterprise','state')).data.alerts.filter(
    (a)=>a.source===difference && a.type==='收水联单量差')
  assert.equal(cases.length,0)
  assert.equal((await row('enterprise',difference)).evidence.closed,false)
  await act('receiver','reconcile',difference,{},409)
  const items=[firstReceipt,secondReceipt].map(r=>({id:r.id,receipt:r.receipt,collected:r.collected,cycle:r.billHistory?.length || 0}))
  await act('enterprise','batchReconcile','',{items},403)
  await act('receiver','batchReconcile','',{items:[items[1],items[1]]},409)
  const race=()=>fetch(base+'action?d1=true',{method:'POST',headers:headers('receiver'),
    body:JSON.stringify({key:'dossiers',action:'batchReconcile',id:'',fields:{items},version})})
  const attempted=await Promise.all([race(),race()])
  assert.deepEqual(attempted.map(r=>r.status).sort(),[200,409])
  assert.equal((await attempted.find(r=>r.ok).json()).data.version,++version)
  const billed=await row('enterprise',second)
  assert.equal(billed.billing,'待企业确认')
  assert.equal(billed.billHistory.length,1)
  assert.notEqual((await row('enterprise',difference)).billing,'待企业确认')
  await act('receiver','batchReconcile','',{items},409)
  await act('enterprise','settle',second)
  console.log('批量对账并发校验、重复联单拦截、异议单跳过及 1.5 吨有效单独立确认通过')
  console.log('两站 1.9、1.5 吨，同车一次接收 3.1 吨，共用一份回执，异议只暂停本单，其他站按实测量对账',firstReceipt.receipt)

  if (process.argv.includes('--extended')) {
    // The approved line is 90 t. Both rejected requests and withdrawals must release their reservations.
    // Confirmed site amounts total 4.8 + 1.9 + 1.5, irrespective of the vehicle's final weigh-in.
    const check = {objectClass:'零散工业废水',route:'零散工业废水',note:'核对资料'}
    const pending = (await save({...appointment,amount:81.8})).id
    await act('enterprise','requestCheck',pending,{authorized:true})
    await act('receiver','returnPickup',pending,{note:'越权退回'},403)
    await act('west','returnPickup',pending,{},400)
    const returned = await act('west','returnPickup',pending,{note:'请补充定性材料'})
    assert.equal(returned.status,'退回修改')
    assert.equal(returned.returnReason,'请补充定性材料')
    assert.ok(!returned.authorized && !returned.requestedAt)
    await save({...appointment,amount:81.8},pending)
    await act('enterprise','requestCheck',pending)
    await act('west','classify',pending,check)
    assert.equal((await act('west','returnPickup',pending,{note:'请补正许可'})).status,'退回修改')
    await save({...appointment,amount:81.8},pending)
    await act('enterprise','requestCheck',pending)
    await act('west','classify',pending,check)
    await act('west','verifyPermit',pending,permit)
    await act('west','returnPickup',pending,{note:'核查已完成'},409)
    await submit(pending)
    await act('receiver','reply',pending,schedule)
    const extra=(await save({...appointment,amount:0.001})).id
    await act('enterprise','requestCheck',extra,{authorized:true})
    await act('west','classify',extra,check)
    await act('west','verifyPermit',extra,permit,409)
    assert.ok(!(await row('enterprise',extra)).permitCheck)
    await act('enterprise','withdraw',extra)
    await act('enterprise','requestCheck',extra)
    await act('west','classify',extra,check)
    await act('west','verifyPermit',extra,permit)
    await submit(extra,409)
    await act('enterprise','withdraw',pending)
    await submit(extra)
    await act('receiver','reject',extra,{note:'本次不受理'})
    console.log('核查双阶段退回原号补正、按实测释放预占、时段协商防超额、手工与授权提交校验通过')
  }

  if (process.argv.includes('--dispatch')) {
    const {verifyDispatch}=await import('./fixtures/dispatch-lifecycle.mjs')
    const alternate=vehicles.find(v=>v.driver===spare.name && v.status==='在线' && !v.volume)
    assert.ok(alternate)
    await verifyDispatch({act,row,authorize,day,checked,alternate,actual,startStation,photo})
  } else {
    await act('enterprise','cancel',agreement,{note:'合同提前终止'})
    assert.equal((await row('receiver',agreement)).pendingPickups.length,0)
    assert.match((await row('receiver',agreement)).taskLabel,/已结清/)
    assert.equal((await act('receiver','closeContract',agreement)).status,'合同注销')
    await save({kind:'pickup',parent:annual,waterType,day},'',400)
  }
  if (process.argv.includes('--extended')) {
    // A contract may cover several categories, each reserved independently within the year.
    const dual = await save({...contract,reference:'TEST-HT-MULTI',items:[
      {waterType,contractAmount:95},{waterType:'漂洗废水',contractAmount:68}]})
    await upload(dual.id,'转移合同')
    await submit(dual.id)
    await act('receiver','approve',dual.id)
    const a={waterType,amount:85,pollutants:'COD',limit:999,contractAmount:999}
    const b={waterType:'漂洗废水',amount:50,pollutants:'悬浮物'}
    const multi={kind:'annual',parent:dual.id,year:'2026',planLines:[a,b]}
    await save({...multi,planLines:[a,a]},'',400)
    await save({...multi,planLines:[a,{...b,waterType:'其他'}]},'',400)
    const annual2=await save(multi)
    await submit(annual2.id)
    const approved=await act('west','approve',annual2.id)
    assert.deepEqual(approved.planLines.map(x=>[x.waterType,x.amount,x.limit,x.contractAmount]),
      [[waterType,85,100,95],['漂洗废水',50,80,68]])
    assert.equal(approved.amount,135)
    for (const line of [a,b]) {
      const draft=await save({...appointment,parent:approved.id,waterType:line.waterType})
      assert.equal(draft.planAmount,line.amount)
      assert.equal(draft.planLineId,approved.id+'/'+line.waterType)
      await act('enterprise','requestCheck',draft.id)
    }
    await save({...appointment,parent:approved.id,waterType:'其他'},'',400)
    const over=await save({...multi,year:'2027',planLines:[{...a,amount:101},b]})
    assert.equal(over.planLines[0].overLimit,true)
    assert.equal(over.planLines[0].overContract,true)
    assert.equal(over.exceeds,true)
    await submit(over.id,400)
    const proofPlan={...multi,year:'2027',planLines:[{...a,amount:101}],explanation:'经核查增加生产量'}
    const split = await save(proofPlan)
    await submit(split.id,400)
    await upload(split.id,'超量证明')
    const distinct = await save({...multi,year:'2027',planLines:[b]})
    await submit(split.id)
    await submit(over.id,409)
    await submit(distinct.id)
    await act('west','approve',split.id,{},400)
    const permitted=await act('west','approve',split.id,{note:'核实扩产材料'})
    assert.equal(permitted.excessReview.opinion,'核实扩产材料')
    console.log('年度计划超签订量与批复量核实通过')
    await act('enterprise','withdraw',distinct.id)
    await submit(over.id,409)
    await submit(distinct.id)
    console.log('合同同年不同类别独立申报，同类在审或已批准禁止重复申报')

    legacySample = true
    const reportFields={kind:'quality',year:'2025',day:'2025-10-01',lab:'样本实验室',reference:'TEST-JC-02',cma:true,
      indicators:[{indicator:'COD',reading:10,limit:10}]}
    const equal=await save(reportFields)
    await upload(equal.id,'检测报告')
    await submit(equal.id,400)
    const metric={...reportFields.indicators[0],unit:'mg/L'}
    await save({...reportFields,indicators:[metric]},equal.id)
    assert.equal((await submit(equal.id)).reviewAlert,undefined)
    await act('enterprise','withdraw',equal.id)
    await save({...reportFields,linkedPickup:difference,indicators:[{...metric,reading:10.01}]},equal.id)
    const linked=await submit(equal.id)
    assert.equal((await request('west','state')).data.alerts.find(a=>a.id===linked.reviewAlert).source,difference)
    console.log('检测缺单位拦截、等于对照值不触发、超过对照值关联原单核查通过')
    console.log('同一合同年度计划两行分别核查，防串类、批复和签约超量提示通过',approved.id)
    legacySample = false
    const second=seed.companies.find(r=>r.type==='处置单位' && r.name!==destination && r.status==='正常')
    await login('second',second)
    await act('second','publishWaterTemplate','',{...publish,company:second.name,terms:'第二中心的条款'})
    const otherDraft=await save({...contract,reference:'ALT-01',destination:second.name})
    assert.equal(otherDraft.contractTemplate.terms,'第二中心的条款')
    assert.notEqual(otherDraft.contractTemplate.version,issued.contractTemplate.version)
    await act('enterprise','delete',otherDraft.id)
    console.log('两家不同处置单位独立模板选择通过')
    const incident={kind:'supplement',subject:'现场情况',occurredDay:day,measures:'现场核对',note:'样本'}
    const note=(await save(incident)).id
    await submit(note)
    await act('west','reject',note,{note:'补充措施'})
    await save({...incident,measures:'补充措施'},note)
    await submit(note)
    assert.equal((await act('west','approve',note)).status,'已办结')
    await save({kind:'closure',note:'普通经办人无权注销'},'',403)
    await login('owner',producer)
    const close=await act('owner','save','',{company,kind:'closure',note:'模拟注销'})
    await act('owner','submit',close.id)
    await act('west','approve',close.id,{note:'核定未结业务'},409)
    await act('owner','withdraw',close.id)
    console.log('其他情况报备原号重提、企业有未结业务不能注销、检测对照值生成待核查工单通过')
    const planFields={kind:'annual',parent:boundary.id,year:'2026',amount:45,waterType,pollutants:'COD'}
    const normal=(await save(planFields)).id
    const competing=(await save(planFields)).id
    await submit(normal)
    await submit(competing,409)
    await act('enterprise','delete',competing)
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

    legacySample = true
    const monthly={kind:'monthly',period:'2026-12',opening:0,generated:8.2,closing:0,water:28.31,power:132.75}
    assert.equal((await save(monthly)).status,'已登记')
    await save(monthly,'',409)
    const outlet={kind:'outlet',company:destination,period:'2026-12',permit:'样本许可',method:'演示处理',outfall:'样本排口',
      opening:0,treated:7.1,discharged:6.7,reuse:0.2,loss:0.2,closing:0.2}
    assert.equal((await act('receiver','save','',outlet)).status,'已登记')
    await act('receiver','save','',outlet,409)
    await save(outlet,'',403)
    const direct=await save({...outlet,company})
    assert.equal(direct.company,company)
    console.log('企业自有排口登记、跨单位写入拦截通过')
    legacySample = false
    const waterTypes=[{waterType,limit:100,category:'有机废水'},{waterType:'漂洗废水',limit:80,category:'有机废水'},
      {waterType:'酸洗废水',limit:30,category:'酸碱废水',remark:'样本三'}]
    const typesChange=await save({...profile,kind:'change',parent,waterTypes,note:'补充批复明细',
      longitude:113.89,latitude:22.9,products:'样本元件',industry:'电子科技、表面处理'})
    for (const name of ['营业执照','环评批复']) await upload(typesChange.id,name)
    await submit(typesChange.id)
    const updatedProfile=await act('west','approve',typesChange.id)
    assert.deepEqual(updatedProfile.waterTypes,waterTypes.map(({waterType,limit})=>({waterType,limit})))
    assert.equal(Object.hasOwn(updatedProfile,'longitude'),false)
    const allTypes=await save({...contract,reference:'ALL-03',items:waterTypes.map(t=>({waterType:t.waterType,contractAmount:t.limit}))})
    await upload(allTypes.id,'转移合同')
    const three=await submit(allTypes.id)
    assert.deepEqual(three.items.map(t=>t.limit),[100,80,30])
    console.log('两类三种水从批复到合同逐条匹配通过',typesChange.id,allTypes.id)
    console.log('企业储水能耗、处理中心排放按月防重通过。现场收运 8.2 吨，整车接收 7.3 吨，处理 7.1 吨，水电单列')
  }
  if (process.argv.includes('--browser') && process.argv.includes('--extended')) {
    const docs=(await request('enterprise','state')).data.dossiers
    const approved=docs.find(d=>d.kind==='annual' && d.status==='通过审核' && d.planLines?.length===2)
    const drafts=[]
    for(const i of [1,2,3]) {
      const draft=await save({...contract,reference:'BATCH-00'+i,items:[{waterType,contractAmount:10+i}]})
      drafts.push(draft.id)
      if (i!==3) await upload(draft.id,'转移合同')
    }
    for (let i=1;i<=11;i++) await save({...contract,reference:String(i).padStart(6,'0'),items:[{waterType,contractAmount:20+i}]})
    const { verifyWaterForms } = await import('./fixtures/water-forms.mjs')
    await verifyWaterForms(new URL(base).origin,sessions.get('enterprise'),approved,agreement,pickup,drafts)
    const completed=(await request('enterprise','state')).data.dossiers
    assert.deepEqual(drafts.map(id=>completed.find(r=>r.id===id).status),['处理中心确认','处理中心确认','草稿'])
    version=(await request('enterprise','state')).version
    await upload(drafts[2],'转移合同')
    assert.equal((await submit(drafts[2])).status,'处理中心确认')
    await submit(drafts[2],400)
    console.log('三份合同两份送审，一份缺附件保留原草稿，补件后重试成功且不可重复提交', ...drafts)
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
