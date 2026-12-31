// Run from the repository root. Use two launches of the same temporary database.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {sitePng,sampleData} from '../../scripts/fixtures/registration-materials.mjs'

const dir=await mkdtemp(join(tmpdir(),'driver-check-'))
const jar=process.env.WASTE_TEST_JAR || fileURLToPath(new URL('../../backend/waste-bootstrap/target/waste-bootstrap.jar',import.meta.url))
const sessions = new Map()
let port,server
async function start() {
  sessions.clear()
  server=spawn('java',['-jar',jar,'--server.address=127.0.0.1','--server.port=0','--waste.driver=vite',
    '--waste.initial-dir='+dir,'--waste.demo-logins=true','--waste.db='+join(dir,'test.sqlite3')],
    {windowsHide:true,env:{...process.env,WASTE_SCENARIO:'dongguan'}})
  let output=''
  for (const stream of [server.stdout,server.stderr]) stream.on('data',chunk=>{output+=chunk})
  for (let n=0;n<400 && !output.includes('Started WasteApplication') && server.exitCode==null;n++) await wait(100)
  port=output.match(/Tomcat started on port (\d+)/)?.[1]
  assert.ok(port && server.exitCode==null,output.slice(-1000))
}
async function stop() {
  if (server && server.exitCode==null && server.signalCode==null) {
    const ended=once(server,'exit')
    server.kill()
    await ended
  }
}
async function api(desk,path,body,expected=200) {
  const host=desk+'.localhost:'+port
  const data=body && JSON.stringify(body)
  const headers={Host:host,Origin:'http://'+host,Cookie:sessions.get(desk)||''}
  if (data) Object.assign(headers,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)})
  const req=request({host:'127.0.0.1',port,path:'/api/v1/'+path,method:data?'POST':'GET',headers})
  const response=once(req,'response')
  req.end(data)
  const [res]=await response
  const cookie=res.headers['set-cookie']?.[0]
  if (cookie) sessions.set(desk,cookie.split(';')[0])
  let raw=''
  res.setEncoding('utf8')
  for await (const chunk of res) raw+=chunk
  const result=JSON.parse(raw)
  assert.equal(res.statusCode,expected,[desk,path,body?.action,result.message].join(' '))
  return result.data
}

const state=desk=>api(desk,'state?d1=true')
const login=desk=>api(desk,'account/workspace-login',{})
const person=s=>s.data.people.find(p=>p.name==='王磊' && p.role==='驾驶员')
const row=(s,id)=>s.data.dossiers.find(r=>r.id===id)
const image={name:'test.png',dataURL:sitePng}

async function checkQualifications() {
  const before=await state('driver')
  const id=person(before).id
  const fields={identityNo:'0'.repeat(18),licenseName:'王磊',licenseNo:'虚拟驾驶证',vehicleType:'B2',
    issued:'2010-01-01',licenseStart:'2020-01-01',longTerm:'是',category:'道路货物运输',
    certificateNo:'虚拟从业证',certificateStart:'2024-01-01',certificateEnd:'2029-01-01',
    licenseFront:image,licenseBack:image,certificate:image}
  const body={key:'people',id,version:before.version,action:'submitDriverQualification',fields}
  const path='driver/qualification'
  await api('desk1',path,body,403)
  await api('driver',path,{...body,fields:{...fields,certificateEnd:'2020-01-01'}},400)
  const saved=await api('driver',path,body)
  assert.equal(person(saved).expiry,person(before).expiry)
  assert.equal(person(saved).driverReview.status,'审核中')
  await api('driver',path,body,409)
  await api('driver',path,{...body,version:saved.version},409)
  const applicationId=person(saved).driverReview.id
  const details=path+'/'+id+'/'+applicationId
  await api('driver',details,undefined,403)
  await api('desk2',details,undefined,403)
  const original=await api('desk3',details)
  assert.equal(original.licenseBack.dataURL,sitePng)
  for (const desk of ['driver','desk2','desk3','desk4']) {
    const view=JSON.stringify(await state(desk))
    assert.ok(!view.includes(fields.identityNo) && !view.includes('虚拟驾驶证') && !view.includes(sitePng))
  }
  const review={key:'people',id,version:saved.version,action:'reviewDriverQualification',
    fields:{applicationId,decision:'通过审核',checked:true,note:'已核对测试件'}}
  await api('driver','action?d1=true',review,403)
  await api('desk3','action?d1=true',review)
  assert.equal(person(await state('driver')).expiry,fields.certificateEnd)
  await api('desk3',details,undefined,409)
  console.log('证件送审、重复提交、原件隔离、权限与审核回写通过')
}

async function verify() {
  await start()
  for (const desk of ['desk1','desk2','desk3','desk4']) await login(desk)
  const credentials={name:'王磊',company:'东莞东部处理中心（模拟）',phone:'13000000001',purpose:'driver'}
  const sms=async()=>({...credentials,...await api('driver','account/sms',credentials)})
  const challenge=await sms()
  await api('driver','account/workspace-login',{...challenge,phone:'13000000002'},400)
  await api('driver','account/workspace-login',challenge,400)
  await api('driver','state?d1=true',undefined,401)
  await api('driver','account/workspace-login',await sms())
  await checkQualifications()
  let snapshot=await state('driver')
  const pending=snapshot.data.dossiers.filter(r=>r.pickupStage==='待接单')
  assert.equal(pending.length,1)
  const {id,plate}=pending[0]
  assert.match(id,/^YW-/)
  assert.equal(plate,'粤S·T0001')
  const act=async(desk,action,fields={},expected=200)=>{
    const result=await api(desk,'action?d1=true',{version:snapshot.version,key:'dossiers',id,action,fields},expected)
    if (expected===200) snapshot=result
  }
  await act('driver','acceptPickup')
  await act('driver','arrivePickup',{position:{latitude:91,longitude:112}},400)
  await act('driver','arrivePickup',{position:{latitude:22.93,longitude:113.8},match:'地点相符'})
  await act('driver','checkSite',{measurementMode:'net',actualType:'清洗废水'})
  await act('driver','startPumping',{measurementMode:'net'})
  await act('driver','verifyPickup',{measurementMode:'net',actual:1.9})
  await act('driver','upload',{...image,purpose:'现场影像'})
  await act('driver','collect',{},409)
  await act('driver','confirmHandover',{},403)
  await act('desk1','confirmHandover')
  await act('driver','collect')
  await act('driver','departPickup')
  await act('driver','factoryArrival',{manifestIds:[id],match:'地点不符'},400)
  await act('driver','factoryArrival',{manifestIds:[id],match:'地点不符',exception:'测试入口调整',
    position:{latitude:22.96,longitude:113.86}})
  await act('driver','factoryArrival',{manifestIds:[id]},409)
  await stop()
  await start()
  for (const desk of ['driver','desk1','desk2','desk3','desk4']) await login(desk)
  const reopened=await state('driver')
  assert.equal(reopened.version,snapshot.version)
  assert.equal(reopened.data.dossiers.filter(r=>r.pickupStage==='待接单').length,0)
  assert.equal(person(reopened).driverReview.status,'通过审核')
  assert.equal(row(reopened,id).siteCheckIn.latitude,22.93)
  assert.equal(row(reopened,id).factoryCheckIn.exception,'测试入口调整')
  assert.equal(row(await state('desk1'),id).factoryCheckIn,undefined)
  assert.equal(row(await state('desk2'),id).siteCheckIn,undefined)
  const day=reopened.today
  await act('desk2','receive',{actual:1.7,actualDay:day,sourceLabel:'到厂称重凭证'})
  await act('desk2','startProcessing')
  await act('desk2','waterReceipt',{disposed:1.6,disposeDay:day,discharge:'未排放',destinationAfter:'厂内回用'})
  await act('desk2','upload',{purpose:'处置凭证',name:'处置凭证.pdf',dataURL:sampleData('处置凭证')})
  for (const file of row(await state('desk3'),id).files) {
    if (file.verification==='待核验') await act('desk3','reviewMaterial',{fileId:file.id,
      materialVersion:file.materialVersion,decision:'核验通过',note:'核对测试材料'})
  }
  await act('desk2','reconcile')
  await act('desk1','settle')
  const end=row(await state('driver'),id)
  assert.deepEqual([end.amount,end.collected,end.received,end.disposed,end.billingAmount],[2,1.9,1.7,1.6,1.9])
  assert.ok(end.receipt && end.billing==='已确认')
  console.log('王磊',id,'完成收运、重启续办、核量接收、回执和对账',end.receipt)
}
try { await verify() } finally {
  await stop()
  await rm(dir,{recursive:true,force:true,maxRetries:3})
}
