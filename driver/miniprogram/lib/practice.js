// Driver-only practice. No platform session, API client or offline dispatch data is used here.
const {tasks, command, proofCommand} = require('./d1')
const {difference} = require('./driver-fields')

const drivers = [
  {id:'01', name:'王磊', plate:'粤S·T0001', start:'acceptPickup', title:'待接单 · 确认接单'},
  {id:'02', name:'李晨', plate:'粤S·Y0002', start:'arrivePickup', title:'已接单 · 到站定位'},
  {id:'03', name:'陈浩', plate:'粤S·Y0003', start:'checkSite', title:'已到达 · 核验站点与类别'},
  {id:'04', name:'周林', plate:'粤S·Y0004', start:'verifyPickup', title:'接水中 · 登记实测量'},
  {id:'05', name:'林涛', plate:'粤S·Y0005', start:'partnerConfirm', title:'待核量 · 现场交接'},
  {id:'06', name:'赵远', plate:'粤S·Y0006', start:'factoryArrival', title:'待到厂 · 核对移交'},
]

const partner = {
  partnerConfirm:{label:'产废企业核量', role:'产废企业', hint:'请核对本站实测量和现场影像，认可后再确认收水。'},
  partnerReceive:{label:'处置企业接收', role:'处置企业', hint:'请核对移交清单和整车实收量。'},
  partnerReceipt:{label:'处理并回传回执', role:'处置企业', hint:'处理完成后生成回执并发起对账。'},
  partnerBill:{label:'企业确认对账', role:'产废企业', hint:'请按本站实测量核对账单。'},
}

const steps = [
  ['acceptPickup','待接单'], ['arrivePickup','待到站'], ['checkSite','待核验'],
  ['startPumping','待接水'], ['verifyPickup','待计量'], ['upload','待上传现场影像'],
  ['partnerConfirm','待企业核量'], ['collect','待确认收水'], ['departPickup','待离站'],
  ['factoryArrival','待到厂打卡'], ['partnerReceive','已到厂'], ['partnerReceipt','已接收'],
  ['partnerBill','待对账'],
]
const namespace = 'driver.practice.v1.'
const company = '东莞东部处理中心（模拟）'

function currentStep(row) {
  if (row.billing === '已确认') return ''
  if (row.receipt) return 'partnerBill'
  if (row.received) return 'partnerReceipt'
  if (row.factoryAt) return 'partnerReceive'
  if (row.tripReady) return 'factoryArrival'
  if (row.departurePending) return 'departPickup'
  // Earlier saves can already have the enterprise decision but still need the photo.
  if (row.verifiedAt) {
    if (!row.evidence.photo) return 'upload'
    return row.handoverAt ? 'collect' : 'partnerConfirm'
  }
  if (row.pumpingAt) return 'verifyPickup'
  if (row.siteCheckedAt) return 'startPumping'
  if (row.arrivedAt) return 'checkSite'
  return row.acceptedAt ? 'arrivePickup' : 'acceptPickup'
}

function progress(row) {
  const next = currentStep(row)
  const stage = next ? steps.find(step => step[0] === next)[1] : '已对账'
  return {stage, next, done:!next}
}

// Only the manual's example trip includes simulated on-board pretreatment.
const receivedAmount = row => row.collected === 1.9 ? 1.7 : row.collected
const processedAmount = row => row.collected === 1.9 && row.received === 1.7 ? 1.6 : row.received

function describe(snapshot) {
  return tasks(snapshot).map(row => {
    const local = progress(row)
    const {next, stage} = local
    const other = partner[next]
    if (other) {
      let hint = other.hint
      if (next === 'partnerReceive') hint += ' 整车实收 ' + receivedAmount(row) + ' 吨，本站按 ' + row.collected + ' 吨对账。'
      if (next === 'partnerReceipt') hint += ' 实际处理 ' + processedAmount(row) + ' 吨。'
      row.actions.unshift({key:next, ...other, hint:hint + ' 本次仅在本机登记，不会提交到平台。'})
      row.hint = other.hint
    }
    if (!next) row.hint = '对账已完成，可在联单详情查看回执和办理记录。'
    return {...row, stage, local:{...local, memoryOnly:!!snapshot.memoryOnly}}
  })
}

function record(row, now, action, note, role = '驾驶员') {
  row.events.push({time:now, action, note:note || '', role})
}

// Store only simulated business milestones. Images, coordinates and login fields stay out of storage.
function apply(row, key, fields, now, proof) {
  if (key !== currentStep(row)) throw new Error('任务进度已更新，请核对当前步骤')
  switch (key) {
    case 'acceptPickup':
      row.acceptedAt = now
      row.pickupStage = '已接单'
      return record(row, now, '确认接单', row.plate)
    case 'arrivePickup':
      row.arrivedAt = now
      row.pickupStage = '已到达'
      return record(row, now, '确认到达', fields.note)
    case 'checkSite':
      if (fields.actualType !== row.waterType) {
        row.siteMismatch = '废水类别与联单不符，请上报异常后重新核验。'
        return record(row, now, '暂停接水', row.siteMismatch)
      }
      delete row.siteMismatch
      row.siteCheckedAt = now
      return record(row, now, '核验站点与类别', row.station + ' · ' + fields.actualType)
    case 'startPumping':
      row.pumpingAt = now
      return record(row, now, '开始接水', row.station)
    case 'verifyPickup':
      if (proof) row.files.push({purpose:'其他佐证', role:'驾驶员', name:proof.name, note:proof.note})
      row.verifiedAmount = fields.actual
      row.verifiedType = row.waterType
      row.verifiedSource = '驾驶员申报本站净重'
      row.verifiedAt = now
      row.differenceReason = fields.note || ''
      row.pickupStage = '已核验'
      return record(row, now, '登记实测量', fields.actual + ' 吨 · 偏差 ' + difference(row.amount, fields.actual).label)
    case 'partnerConfirm':
      row.handoverDecision = '交接确认（模拟）'
      row.handoverAt = now
      return record(row, now, '企业核量确认', row.verifiedAmount + ' 吨', '产废企业')
    case 'upload':
      row.evidence.photo = true
      return record(row, now, '上传现场影像', fields.name)
    case 'collect':
      row.collected = row.verifiedAmount
      row.status = '转移中'
      row.pickupStage = '已收水'
      row.departurePending = true
      return record(row, now, '确认本站收水', row.collected + ' 吨')
    case 'departPickup':
      row.departurePending = false
      row.tripReady = true
      return record(row, now, '驶往处置中心', row.destination)
    case 'factoryArrival':
      row.factoryAt = now
      return record(row, now, '到厂打卡', row.manifestNo)
    case 'partnerReceive':
      row.status = '已接收'
      row.received = receivedAmount(row)
      row.receiveId = 'JS-' + row.id
      return record(row, now, '整车接收', row.received + ' 吨', '处置企业')
    case 'partnerReceipt':
      row.disposed = processedAmount(row)
      row.receipt = 'HZ-' + row.id
      row.billing = '待企业确认'
      return record(row, now, '完成处理并回传回执', row.receipt, '处置企业')
    case 'partnerBill':
      row.billing = '已确认'
      row.billingAmount = row.collected
      return record(row, now, '确认对账', row.billingAmount + ' 吨', '产废企业')
    default: throw new Error('无效的任务操作')
  }
}

function initial(profile, now) {
  const id = 'YS-' + now.slice(2,7).replace('-','') + '-0' + profile.id
  const row = {
    id, manifestNo:id, tripNo:'CC-' + id, dispatchId:'DD-' + id, stopIndex:1, kind:'pickup',
    driver:profile.name, driverCompany:company, plate:profile.plate, destination:company,
    company:'东莞清源电子制造（模拟）', station:'清洗车间 1 号收集点', waterType:'清洗废水',
    amount:2, workDay:now.slice(0,10), workSlot:'14:00–17:00', status:'待转移',
    pickupStage:'待接单', pickupFlowVersion:3, meteringVersion:1, files:[], evidence:{photo:false}, events:[],
  }
  record(row, now, '收到派单', row.company, '产业中心')
  // Seed later starts with the same preceding transitions, including their event history.
  for (const [key] of steps) {
    if (key === profile.start) break
    const fields = {actualType:row.waterType, actual:1.9, name:'示例现场影像.png'}
    apply(row, key, fields, now)
  }
  return {version:1, row, alerts:[]}
}

function open(id, storage, now, reset = false) {
  const profile = drivers.find(item => item.id === id)
  if (!profile) throw new Error('请选择司机')
  let saved
  try { saved = storage.getStorageSync(namespace + id) } catch (_) { /* storage may be unavailable */ }
  const valid = saved && saved.row && saved.row.driver === profile.name && saved.row.plate === profile.plate &&
    Array.isArray(saved.row.events) && Array.isArray(saved.alerts) && Number.isInteger(saved.version)
  const state = !reset && valid ? saved : initial(profile, now)
  // Older tasks stored the dispatch title in the first event. Keep all notes and read counts.
  const dispatch = state.row.events[0]
  if (dispatch && dispatch.role === '产业中心' && dispatch.action === '收到演示派单') dispatch.action = '收到派单'
  const current = {role:'驾驶员', account:'practice-' + id, name:profile.name, company}
  const snapshot = {practice:id, today:now.slice(0,10), asOf:now, version:state.version, current,
    data:{people:[{...current, status:'正常', expiry:'2099-12-31'}], dossiers:[state.row], alerts:state.alerts}}
  if (reset) {
    if (valid) snapshot.version = saved.version + 1
    save(snapshot, storage)
  }
  return snapshot
}

function save(snapshot, storage) {
  const {practice, version, data} = snapshot
  try {
    storage.setStorageSync(namespace + practice, {version, row:data.dossiers[0], alerts:data.alerts})
  } catch (_) { snapshot.memoryOnly = true }
}

function submit(snapshot, row, key, values, now) {
  if (!snapshot.practice || row.id !== snapshot.data.dossiers[0].id) throw new Error('请重新选择任务')
  const next = JSON.parse(JSON.stringify(snapshot))
  const item = next.data.dossiers[0]
  next.asOf = now
  next.version++
  if (key === 'readNotice') {
    item.readCount = item.events.length
  } else if (Object.hasOwnProperty.call(partner, key)) {
    apply(item, key, {}, now)
  } else {
    const body = command(snapshot, row, key, values)
    const f = body.fields
    if (key === 'reportTransport') {
      next.data.alerts.unshift({id:'YC-YS-' + next.version, source:row.id, type:f.type, reason:f.note,
        handling:'产业中心', status:'已登记（模拟）', occurredAt:f.day + ' ' + f.time, location:f.location})
      record(item, now, '上报异常', f.type + ' · ' + f.note)
    } else if (key === 'meterReading') {
      record(item, now, '补充计量佐证', f.sourceKind + ' · ' + f.reference)
    } else {
      const proof = proofCommand(body, row, values.proof)
      apply(item, key, f, now, proof && proof.fields)
    }
  }
  return next
}

module.exports = {drivers, progress, describe, open, save, submit}
