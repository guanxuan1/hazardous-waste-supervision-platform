const test = require('node:test')
const assert = require('node:assert/strict')
const {tasks, form, command, proofCommand, manifestIds} = require('../miniprogram/lib/d1')
const {identity, documents, qualification, demoRecognition, validateDocuments, difference, matchOrder, checkInText} =
  require('../miniprogram/lib/driver-fields')

const current = {role:'驾驶员', name:'模拟司机', company:'演示承运单位'}
const person = {...current, status:'正常', expiry:'2028-01-01'}
const photo = {name:'计量凭证.png', dataURL:'data:image/png;base64,AA=='}
const site = {id:'YW-1', kind:'pickup', status:'待转移', pickupFlowVersion:3, meteringVersion:1,
  driver:current.name, driverCompany:current.company, dispatchId:'DD-1', tripNo:'CC-1', stopIndex:1,
  manifestNo:'LD-1', amount:2, waterType:'清洗废水', pickupStage:'已到达', arrivedAt:'2026-12-17 10:00:00'}
const snapshot = (...dossiers) => ({current, version:1, today:'2026-12-17', data:{people:[person], dossiers}})

test('登录信息与平台人员资质分开校验，缺档、重名或过期不能接单', () => {
  assert.throws(() => identity({...current,mobile:'123'}), /手机号/)
  const state = snapshot(site)
  assert.equal(qualification(state).valid, true)
  for (const people of [[],[person,person],[{...person,expiry:'2026-12-16'}],[{...person,company:'其他单位'}]]) {
    state.data.people = people
    assert.equal(tasks(state).length, 0)
    assert.throws(() => command(state,site,'checkSite',{scanned:site.id}), /任务已变化/)
  }
})

test('资质核验含 15 个字段，长期有效只免除驾驶证截止日期，模拟识别保留手填内容', () => {
  const images = {licenseFront:photo, licenseBack:photo, certificate:photo}
  assert.equal(documents().length, 15)
  assert.equal(documents('是').length, 14)
  assert.ok(documents('是').some(f => f.name === 'certificateEnd'))
  const state = snapshot()
  const initial = {longTerm:'是', vehicleType:'A2', identityNo:'0'.repeat(18)}
  const license = demoRecognition('licenseBack', initial, images, state)
  assert.equal(license.vehicleType, 'A2')
  const values = demoRecognition('certificate', license, images, state)
  delete values.licenseEnd
  validateDocuments(values, images, state)
  assert.throws(() => validateDocuments(values, {...images,licenseBack:null}, state), /副页照片/)
  assert.throws(() => validateDocuments({...values,certificateEnd:'2026-02-30'}, images, state), /日期/)
  assert.throws(() => validateDocuments({...values,certificateEnd:'2025-12-01'}, images, state), /有效期/)
})

test('站点和类别由联单带入，可直接提交，选用扫码时拦截错码和错类', () => {
  assert.equal(tasks(snapshot(site))[0].actions[0].label, '核验站点与类别')
  assert.deepEqual(form(snapshot(site),site,'checkSite'), [])
  assert.deepEqual(command(snapshot(site),site,'checkSite').fields, {actualType:'清洗废水',measurementMode:'net'})
  assert.equal(matchOrder(site,' LD-1 '), true)
  assert.throws(() => command(snapshot(site),site,'checkSite',{scanned:'YW-11'}), /扫码|扫描/)
  const body = command(snapshot(site),site,'checkSite',{scanned:site.id,actualType:'检测废水'})
  assert.deepEqual(body.fields, {actualType:'检测废水',measurementMode:'net'})
  const mismatch = {...site,siteMismatch:'废水类别与联单不符'}
  assert.ok(!tasks(snapshot(mismatch))[0].actions.some(a => a.key === 'startPumping'))
  assert.equal(form(snapshot(mismatch),mismatch,'reportTransport')[0].value, '类别不符')
})

test('只填本站净重，默认申请量，按千克比较，偏差说明和凭证可选', () => {
  const row = {...site,pumpingAt:'2026-12-17 10:01:00'}
  const verify = values => command(snapshot(row),row,'verifyPickup',values)
  assert.equal(difference(0.3,0.299).label,'-0.001 吨')
  assert.equal(difference(1.1,1.101).label,'+0.001 吨')
  assert.throws(() => verify({actual:'1.0001'}),/三位小数/)
  const inputs = form(snapshot(row),row,'verifyPickup',{actual:'1.9'})
  assert.deepEqual(inputs.map(f => [f.name,f.label,f.value]), [['actual','本站收水净重（吨）','2']])
  assert.equal(difference(2,1.9).comparison,'少 0.1 吨')
  assert.equal(difference(2,2.001).comparison,'多 0.001 吨')
  assert.deepEqual(verify({}).fields,{actual:2,measurementMode:'net'})
  const measured = verify({actual:'1.9'})
  assert.deepEqual(measured.fields,{actual:1.9,measurementMode:'net'})
  assert.equal(proofCommand(measured,row),null)
  assert.deepEqual(verify({actual:'1.9',supplement:true,proof:''}).fields,measured.fields)
  assert.match(verify({actual:'1.9',reason:'已核对'}).fields.note,/已核对/)
  const values = {actual:'1.9',reason:'核量差异',opinion:'已核实'}
  const body = verify({...values,proof:photo})
  assert.equal(body.fields.actual,1.9)
  assert.match(body.fields.note,/核量差异.*已核实/)
  assert.equal(body.fields.dataURL,undefined)
  const upload = proofCommand(body,row,photo)
  assert.equal(upload.fields.purpose,'其他佐证')
  row.files = [{role:'驾驶员',purpose:upload.fields.purpose,note:upload.fields.note}]
  assert.equal(proofCommand(verify(values),row),null)
  assert.throws(() => verify({...values,actual:'0'}),/大于零/)
})

test('先上传影像再等企业核量，两者齐全且复核通过才能按原净重收水', () => {
  const row = {...site,pickupStage:'已核验',verifiedAmount:1.9}
  const actions = () => tasks(snapshot(row))[0].actions.map(a => a.key)
  assert.deepEqual(actions(), ['upload','reportTransport'])
  assert.throws(() => command(snapshot(row),row,'upload'),/PNG/)
  assert.equal(command(snapshot(row),row,'upload',{attachment:photo}).fields.purpose,'现场影像')
  row.evidence = {photo:true}
  assert.deepEqual(actions(), ['reportTransport'])
  assert.throws(() => command(snapshot(row),row,'collect'),/任务已变化/)
  row.handoverAt = '2026-12-17 10:05:00'
  assert.deepEqual(command(snapshot(row),row,'collect').fields,{})
  row.meterReviewPending = true
  assert.ok(!actions().includes('collect'))
  row.meterReviewPending = false
  row.handoverDecision = '交接异议'
  assert.ok(!actions().includes('collect'))
  row.handoverReview = '已办结'
  assert.ok(actions().includes('collect'))
  row.evidence.photo = false
  assert.ok(actions().includes('upload') && !actions().includes('collect'))
})

test('到厂可人工核对，地点异常须有说明，位置与本人同车联单一并提交', () => {
  const row = {...site,status:'转移中',tripReady:true}
  const state = snapshot({...row,id:'YW-2',stopIndex:2},row,{...row,id:'YW-3',driver:'其他司机'},
    {...row,id:'YW-4',tripNo:'CC-2'})
  const arrive = values => command(state,row,'factoryArrival',values)
  assert.deepEqual(manifestIds(state,row), ['YW-1','YW-2'])
  assert.equal(tasks(state).find(r => r.id===row.id).actions[0].label,'到厂打卡')
  assert.deepEqual(form(state,row,'factoryArrival'),[])
  assert.deepEqual(arrive({}).fields, {match:'地点相符',manifestIds:['YW-1','YW-2']})
  const point = {latitude:22.9,longitude:113.9}
  assert.throws(() => arrive({point,match:'地点不符'}),/到厂异常说明/)
  assert.deepEqual(arrive({point,match:'地点相符'}).fields.position,point)
  assert.match(checkInText({...point,exception:'入口临时调整'}),/22.900000.*入口临时调整/)
  assert.match(checkInText({source:'人工核对'}),/未获取定位/)
  const accepted = {...site,pickupStage:'已接单'}
  assert.equal(command(snapshot(accepted),accepted,'arrivePickup').fields.match,'地点相符')
  assert.throws(() => command(snapshot(accepted),accepted,'arrivePickup',{match:'地点不符'}),/到站异常说明/)
})
