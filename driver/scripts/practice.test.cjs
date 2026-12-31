const test = require('node:test')
const assert = require('node:assert/strict')
const practice = require('../miniprogram/lib/practice')
const {command} = require('../miniprogram/lib/d1')
const {desk} = require('../miniprogram/lib/desk')

const now = '2026-12-17 09:00:00'
const sample = {name:'示例计量凭证.png', sample:true}
const position = '模拟定位 · 收集点'
function memory() {
  const store = new Map()
  return {getStorageSync:key => store.get(key), setStorageSync:(key, value) => store.set(key, value)}
}
const task = snapshot => practice.describe(snapshot)[0]
const step = (snapshot, key, fields = {}) => practice.submit(snapshot, task(snapshot), key, fields, now)

test('王磊按手册完成收运到对账，站点、接收、处理和对账量独立', () => {
  let state = practice.open('01', memory(), now)
  assert.equal(state.current.name, '王磊')
  const perform = (key, fields) => {
    const row = task(state)
    assert.equal(row.actions[0].key, key)
    assert.equal(practice.progress(row).next, key)
    state = step(state, key, fields)
  }
  perform('acceptPickup')
  perform('arrivePickup')
  perform('checkSite')
  perform('startPumping')
  perform('verifyPickup', {actual:'1.9'})
  assert.equal(task(state).proof,null)
  assert.equal(task(state).deviation.comparison,'少 0.1 吨')
  assert.throws(() => step(state, 'partnerConfirm'), /任务进度/)
  perform('upload', {attachment:{name:'现场交接.png', dataURL:'data:image/png;base64,AA=='}})
  assert.throws(() => step(state, 'collect'), /任务已变化/)
  perform('partnerConfirm')
  perform('collect')
  assert.equal(task(state).stage,'待离站')
  perform('departPickup')
  perform('factoryArrival', {position:'模拟厂区'})
  assert.equal(task(state).stage,'已到厂')
  perform('partnerReceive')
  assert.equal(task(state).stage,'已接收')
  perform('partnerReceipt')
  perform('partnerBill')
  const finished = task(state)
  assert.deepEqual([finished.amount,finished.collected,finished.received,finished.disposed,finished.billingAmount],
    [2,1.9,1.7,1.6,1.9])
  assert.equal(finished.stage,'已对账')
  assert.match(finished.receipt,/^HZ-YS-/)
  assert.equal(finished.events.length,14)
  assert.equal(finished.actions.length,0)
  assert.equal(desk([finished], [], 'water/manifest', '', finished.receipt).items[0].id,finished.id)
  assert.ok(!JSON.stringify(state).includes('base64'))
  assert.throws(() => step(state,'partnerBill'), /进度/)
})

test('原有已核量未上传的本机任务能继续，不重复核量，保留选填材料和意见', () => {
  const storage = memory()
  const saved = step(practice.open('04',storage,now), 'verifyPickup',
    {actual:'1.8',reason:'现场复测',opinion:'认可',proof:sample})
  saved.data.dossiers[0].handoverAt = now
  practice.save(saved,storage)
  const restored = practice.open('04',storage,now)
  assert.equal(task(restored).actions[0].key,'upload')
  const uploaded = step(restored,'upload',{attachment:sample})
  assert.equal(task(uploaded).actions[0].key,'collect')
  assert.equal(task(uploaded).proof.name,sample.name)
  assert.match(task(uploaded).differenceReason,/现场复测.*认可/)
  const departed = step(step(uploaded,'collect'),'departPickup')
  assert.equal(task(step(step(departed,'factoryArrival'),'partnerReceive')).received,1.8)
})

test('不同司机可从指定步骤开始，切换和重置互不影响', () => {
  const storage = memory()
  const open = (id, reset) => practice.open(id, storage, now, reset)
  for (const driver of practice.drivers) assert.equal(task(open(driver.id)).actions[0].key, driver.start)
  const wang = step(open('01'),'acceptPickup')
  practice.save(wang, storage)
  const chen = open('03')
  assert.throws(() => practice.submit(chen, task(wang), 'arrivePickup', {position}, now), /重新选择任务/)
  assert.throws(() => step(chen, 'checkSite', {scanned:task(wang).id}), /扫描/)
  const mismatch = step(chen, 'checkSite', {scanned:task(chen).id,actualType:'研磨废水'})
  assert.ok(task(mismatch).siteMismatch)
  assert.throws(() => step(mismatch,'startPumping'),/任务已变化/)
  const reported = step(mismatch,'reportTransport',{type:'类别不符',location:'收集点',note:'需复核'})
  assert.equal(reported.data.alerts.length,1)
  const fixed = step(reported,'checkSite',{scanned:task(chen).id,actualType:'清洗废水'})
  practice.save(fixed, storage)
  assert.equal(task(open('01')).stage,'待到站')
  assert.equal(task(open('01', true)).stage,'待接单')
  assert.equal(task(open('03')).stage,'待接水')
  assert.equal(task(step(open('03'),'readNotice')).readCount,task(fixed).events.length)
})

test('演示操作不能套用到平台快照，平台仍然要求真实图片', () => {
  const state = practice.open('04', memory(), now)
  const row = task(state)
  delete state.practice
  assert.throws(() => practice.submit(state, row, 'verifyPickup', {actual:2,proof:sample}, now), /重新选择任务/)
  assert.throws(() => command(state, row, 'verifyPickup', {actual:2,proof:sample}), /PNG/)
})

test('旧派单复用普通通知标题，保留办理进度、原始说明和已读状态', () => {
  const storage = memory()
  const saved = step(practice.open('01', storage, now), 'acceptPickup')
  const original = saved.data.dossiers[0]
  original.events[0].action = '收到演示派单'
  original.readCount = 1
  practice.save(saved, storage)
  const rows = practice.describe(practice.open('01', storage, now))
  const notices = desk(rows, [], 'messages', '', '')
  const first = notices.events.find(event => event.title === '收到派单')
  assert.equal(first.detail, '产业中心 · ' + original.company)
  assert.equal(rows[0].events[0].action, '收到派单')
  assert.equal(rows[0].actions[0].label, '确认到达')
  assert.equal(rows[0].readCount, 1)
  assert.equal(notices.unread, 1)
})

test('王磊的在线列表只使用服务端派单，接单写回同一张 YW 联单', async t => {
  let page
  const requests = []
  global.wx = {...memory(),pageScrollTo(){},request(options){requests.push(options.url); options.fail()}}
  global.Page = obj => {page = {...obj, setData(change){Object.assign(this.data,change)}}}
  t.after(() => {delete global.wx; delete global.Page})
  require('../miniprogram/pages/platform/index')
  const current = {account:'demo04', name:'王磊', role:'驾驶员', company:'东莞东部处理中心（模拟）'}
  const dossiers = Array.from({length:16}, (_, i) => ({id:'YW-' + i, kind:'pickup', status:'已接收',
    legacyPickup:true, driver:current.name, driverCompany:current.company}))
  const state = {version:28, today:'2026-12-17', current,
    data:{people:[{...current, status:'正常', expiry:'2027-12-31'}], dossiers, alerts:[]}}
  page.clear()
  page.show(state)
  assert.equal(page.data.view.count,16)
  const assigned = {...dossiers[0],id:'YW-2612-296',company:'穗澜新材料',legacyPickup:false,
    workDay:state.today,status:'待转移',pickupStage:'待接单'}
  const online = {...state,data:{...state.data,dossiers:[...dossiers,assigned]}}
  page.show(online)
  global.wx.showToast = () => {}
  global.wx.request = options => {
    requests.push(options.url.split('/api/v1/')[1])
    if (options.method === 'POST') {
      assert.equal(options.data.id,assigned.id)
      assert.equal(options.data.action,'acceptPickup')
      assigned.pickupStage = '已接单'
      online.version++
    }
    options.success({statusCode:200,data:{code:'0',data:online}})
  }
  const first = page.data.view.items[0]
  assert.equal(page.data.view.count, 17)
  assert.equal(first.workDay, state.today)
  assert.equal(first.actions[0].label,'确认接单')
  assert.equal(page.data.demo, null)
  await page.edit({currentTarget:{dataset:{id:first.id, key:'acceptPickup'}}})
  await page.submit()
  assert.equal(page.data.error,'')
  page.clear()
  page.show(online)
  assert.equal(page.data.view.items[0].actions[0].label,'确认到达')
  assert.equal(page.data.view.items[1].actions[0].label,'补传现场影像')
  const dispatched = {...dossiers[0],id:'YW-2612-302',company:'清源电子',legacyPickup:false,
    status:'待转移',pickupStage:'待接单'}
  page.show({...state,data:{...state.data,dossiers:[...online.data.dossiers,dispatched]}})
  assert.equal(page.data.view.items[0].id,dispatched.id)
  page.search({detail:{value:'yw-2612-302'}})
  assert.deepEqual(page.data.view.items.map(r=>r.id),[dispatched.id])
  page.search({detail:{value:'清源电子'}})
  assert.equal(page.data.view.items[0].id,dispatched.id)
  page.clearSearch()
  assert.equal(page.data.view.items.length,18)
  assert.deepEqual(requests,['state?d1=true','action?d1=true'])
  assert.equal(dossiers.length,16)
  page.clear()
  page.show({...state,current:{...current,account:'other'}})
  assert.equal(page.data.view.count,16)
  assert.ok(!page.data.view.items.some(row => row.local))
})
