import { expect, test, vi } from 'vitest'
import { approvedProfiles, availableParents, isManifest, missingFiles, planBalance, nextStep, procedures, requiredFiles } from './records.js'
import { waterKinds, waterPath, waterTitle } from './sections'
import { pickupAction } from '../../workspace/ledger'
import { actionPath } from '../../workspace/water-tasks'
import { processSheet } from './forms.js'
import { meteringActions, transferSheet } from './metering.js'
import { btn } from '../../../components/operations/ui.js'
import { exportRows } from './list.js'

// Only inspect the form schema. The DOM adapter registers browser handlers at import time.
vi.mock('../../../components/operations/ui.js', () => ({btn: vi.fn(label => label), esc: String}))

test('联单导出保留不同的申请号，同号旧单也可查回原单', () => {
  const raw = {id:'YW-1',kind:'pickup',manifestNo:'LS-1'}
  const old = {id:'YW-2',kind:'pickup'}
  const [titles, first, second] = exportRows([raw,old],true)
  expect(titles.slice(0,2)).toEqual(['联单号','收运申请号'])
  expect(first.slice(0,2)).toEqual(['LS-1','YW-1'])
  expect(second.slice(0,2)).toEqual(['YW-2','YW-2'])
  expect(exportRows([{...old,manifestNo:old.id}], true)[0]).toEqual(['联单号'])
  expect(exportRows([old],false)[0]).toEqual(['收运申请号'])
})

test('申请按合同年度和类别分别占量，撤回释放，收运后只用一次实测值', () => {
  const line = { waterType: '清洗', amount: 85 }
  const pickup = { kind:'pickup', id:'A', parent:'plan', waterType:'清洗', status:'处理中心确认', amount:5 }
  const rows = [pickup, {...pickup, id:'B',waterType:'漂洗'}, {...pickup,id:'C',parent:'other'}]
  const balance = () => planBalance(rows, 'plan', line)
  expect(balance()).toEqual({trips:0,sent:0,pending:5000,left:80000})
  pickup.status = '草稿'
  expect(balance().left).toBe(85000)
  for (const status of ['待确认时段','待调度','待转移']) {
    pickup.status = status
    expect(balance().left).toBe(80000)
  }
  pickup.status = '已拒收'
  expect(balance().left).toBe(85000)
  Object.assign(pickup, {status:'已接收', collected:4.801, received:4.8})
  expect(balance()).toEqual({trips:1,sent:4801,pending:0,left:80199})
})

test('四端废水标签与岗位及旧链接保持一致', () => {
  const all = ['filing','closure','agreement','annual','pickup','manifest','outlet']
  const bureau = ['filing','change','closure','agreement','annual','pickup','manifest','outlet']
  expect(waterKinds('企业经办人')).toEqual(all)
  for (const role of ['审批员', '复核员', '核查员']) expect(waterKinds(role)).toEqual(bureau)
  expect(waterKinds('访客')).toEqual([])
  expect(waterKinds('处置员')).toEqual(['agreement', 'pickup', 'manifest', 'outlet'])
  for (const role of ['驾驶员', '运维员','演示管理员']) expect(waterKinds(role)).toEqual(['pickup','manifest'])
  expect(waterKinds('未授权')).toEqual([])
  expect(waterTitle('驾驶员', 'pickup')).toBe('站点作业')
  expect(waterTitle('处置员', 'pickup')).toBe('收运受理')
  const platform = { type: 'platform', role: '调度员', company: '园区监管中心' }
  expect(waterKinds(platform)).toEqual(['pickup','manifest'])
  expect(waterPath(platform, 'pickup')).toBe('water/pickup')
})

test('六类手续对应用途，组合附件去重，已传项目不再提示', () => {
  const permit = ['排污登记情况文件', '排污证文件']
  const documents = [['环评批复'], ['环评批复'], ['排污报告'], permit, ['登记表备案情况文件'], permit]
  procedures.forEach((procedure, index) => {
    expect(requiredFiles({ kind: 'filing', procedures: [procedure] })).toEqual(['营业执照', ...documents[index]])
  })
  const change = { kind: 'change', procedures: procedures.slice(2, 5), files: [{ purpose: '排污证文件' }] }
  expect(missingFiles(change)).toEqual(['营业执照', '排污报告', '排污登记情况文件', '登记表备案情况文件'])
})

test('逐类比较合同四位小数，未明确批复量不按零计算', () => {
  const profile = { waterTypes: [{ waterType: '甲', limit: 100 }, { waterType: '乙', limit: null }] }
  const items = [{ waterType: '甲', contractAmount: 100 }, { waterType: '乙', contractAmount: 5 }]
  const contract = { kind: 'agreement', items, files: [{ purpose: '转移合同' }] }
  expect(missingFiles(contract, profile)).toEqual([])
  items[0].contractAmount = 100.0001
  expect(missingFiles(contract, profile)).toEqual(['超量证明'])
})

test('仅生效版本可用于变更或签约，保留历史引用', () => {
  const old = { kind: 'filing', company: '甲', status: '通过审核', profileVersion: 1, effective: false }
  const current = { ...old, kind: 'change', profileVersion: 2, effective: true }
  const other = { ...old, company: '乙' }
  const rows = [current, old, other, { ...current, profileVersion: 3, status: '审核中' }]
  expect([...approvedProfiles(rows).values()]).toEqual([current])
  expect(rows[1]).toBe(old)
})

test('计划须关联有效合同，收运须关联合同主体一致的已批计划', () => {
  const agreement = { kind: 'agreement', company: '甲', id: 'A', status: '合同有效', expiry: '2026-12-17' }
  const annual = { kind: 'annual', company: '甲', parent: 'A', status: '通过审核' }
  const dossiers = [agreement, { ...agreement, id: 'B', expiry: '2026-12-16' }, { ...agreement, id: 'C', status: '合同注销' },
    annual, { ...annual, company: '乙' }, { ...annual, status: '审核中' }, { ...annual, parent: 'B' }]
  const c = { today: '2026-12-17', data: { dossiers } }
  expect(availableParents(c, 'annual')).toEqual([agreement])
  expect(availableParents(c, 'pickup')).toEqual([annual])
})

test('草稿、核查及已提交申请不进入联单，兼容已接收的旧单', () => {
  const row = { kind: 'pickup', status: '草稿' }
  for (const status of ['草稿', '待定性暂存/核查', '处理中心确认']) expect(isManifest({ ...row, status })).toBe(false)
  expect(nextStep(row)).toContain('发起核查')
  expect(nextStep({ ...row, evidence: { determined: true } })).toContain('核验接收资质')
  expect(nextStep({ ...row, evidence: { determined: true, permitted: true } })).toContain('正式提交')
  for (const status of ['待转移', '转移中', '已接收']) expect(isManifest({ ...row, status })).toBe(true)
})

test('拉水联单到达后先核验类别与水量，再拍照确认收水，旧单沿用原来的进度', () => {
  const row = { kind: 'pickup', status: '待转移' }
  const current = { ...row, pickupFlowVersion: 2, pickupStage: '已到达' }
  expect(nextStep(current)).toContain('核验类别与水量')
  expect(nextStep({ ...current, pickupStage: '已核验' })).toContain('现场影像')
  expect(nextStep({ ...current, pickupStage: '已核验', evidence: { photo: true } })).toContain('确认收水')
  expect(nextStep({ ...row, pickupStage: '待接单' })).toContain('接单')
  expect(nextStep({ ...row, pickupStage: '已接单' })).toContain('到达')
  for (const pickupStage of ['已到达', undefined]) {
    expect(nextStep({ ...row, pickupStage })).toContain('现场影像')
    expect(nextStep({ ...row, pickupStage, evidence: { photo: true } })).toContain('核对废水类别')
  }
  expect(nextStep({ ...row, status: '转移中' })).toContain('整车实收量')
})

test('调度和司机待办打开原单，核对证据时只显示当前可办的下一步', () => {
  const row = { kind: 'pickup', id: 'YW-1', mine: true, status: '处理中心确认', taskRole: '处置员' }
  expect(actionPath(row, '调度员')).toBe('outfall/YW-1')
  expect(pickupAction(row)).toBe('approve')
  expect(pickupAction({ ...row, status: '待调度', taskRole: '调度员' })).toBe('dispatchPickup')
  expect(pickupAction({ ...row, mine: false })).toBeUndefined()
  const assigned = { ...row, status: '待转移', taskRole: '驾驶员', evidence: { photo: false } }
  const current = { ...assigned, pickupFlowVersion: 2, pickupStage: '已到达' }
  expect(pickupAction(current)).toBe('verifyPickup')
  expect(pickupAction({ ...current, mine: false })).toBeUndefined()
  expect(pickupAction({ ...current, pickupStage: '已核验' })).toBe('upload')
  expect(pickupAction({ ...current, pickupStage: '已核验', evidence: { photo: true } })).toBe('collect')
  for (const [pickupStage, step] of [['待接单', 'acceptPickup'], ['已接单', 'arrivePickup'], ['已到达', 'upload']]) {
    const task = { ...assigned, pickupStage }
    expect(actionPath(task, '驾驶员')).toBe('outfall/YW-1')
    expect(pickupAction(task)).toBe(step)
    expect(pickupAction({ ...task, mine: false })).toBeUndefined()
  }
  expect(pickupAction({ ...assigned, pickupStage: '已到达', evidence: { photo: true } })).toBe('collect')
  expect(pickupAction({ ...row, status: '转移中' })).toBe('receive')
  expect(actionPath({ ...row, status: '已接收' }, '处置员')).toBe('governance/YW-1')
})

test('司机仅录入本站净重，企业核量和确认收水只读，接收时仍需独立计量', () => {
  const row = { id: 'YW-1', kind: 'pickup', waterType: '清洗废水', amount: 5, pickupFlowVersion: 2,
    verifiedType: '清洗废水', verifiedAmount: 4.8, verifiedDay: '2026-12-17', verifiedSource: '磅单 01' }
  function formFields(action, record) {
    let fields
    const c = { data: { vehicles: [] }, today: row.verifiedDay, form: (_, inputs) => { fields = inputs } }
    processSheet(c, record, action, action)
    return fields
  }
  const inputs = (fields) => fields.filter(f => !f.displayOnly).map(f => f.key)
  expect(inputs(formFields('verifyPickup', row))).toEqual(['actual'])
  const confirmation = formFields('collect', row)
  expect(inputs(confirmation)).toEqual([])
  expect(confirmation.find(f => f.key === 'verifiedAmount')).toMatchObject({ value: 4.8, displayOnly: true })
  expect(inputs(formFields('receive', { ...row, collected: 4.8 }))).toEqual(['actualDay', 'actual', 'sourceLabel'])
  expect(inputs(formFields('collect', { ...row, pickupFlowVersion: undefined }))).toEqual(['actual'])
  const old = { ...row, preWeigh:{weight:8,sourceLabel:'前称凭证'} }
  const net = formFields('confirmHandover', { ...old, measurementMode:'net', verifiedSource:'驾驶员申报本站净重' })
  expect(inputs(net)).toEqual([])
  expect(net.some(f => f.key === 'weights')).toBe(false)
  expect(formFields('confirmHandover',{...old,afterWeight:12.8}).find(f=>f.key==='weights').value).toBe('8 → 12.8')
})

const station = {kind:'pickup',id:'YW-1',tripNo:'CC-1',stopIndex:1,plate:'测试车牌',driver:'示例司机',station:'一号站',
  waterType:'清洗废水',amount:2.1,status:'待转移',taskRole:'驾驶员',mine:true, pickupFlowVersion:2,
  pickupStage:'已到达',meteringVersion:1,evidence:{photo:false}}
const driverContext = () => ({role:'驾驶员',can:()=>false,today:'2026-12-17',form:vi.fn(),act:vi.fn()})

test.each([
  [{},'checkSite','核验站点与类别'],
  [{siteCheckedAt:'09:00',preWeighError:'秤号不符'},'checkSite','核验站点与类别'],
  [{siteCheckedAt:'09:00',preWeigh:{calibration:'2026-10-01'},taskLabel:'核验站点与类别'},'checkSite','核验站点与类别'],
  [{siteCheckedAt:'09:00'},'startPumping','开始接水'],
  [{siteCheckedAt:'09:00',pumpingAt:'09:30'},'verifyPickup','登记实测量'],
  [{siteCheckedAt:'09:00',pumpingAt:'09:30',preWeigh:{weight:9.3}},'verifyPickup','登记实测量'],
])('司机现场步骤 %s 只提交操作所需数据', (changes,action,label) => {
  const row = {...station,...changes}
  const c = driverContext()
  btn.mockClear()
  expect(meteringActions(c,row)).not.toContain('接水前称重')
  expect(nextStep(row)).toBe('待我'+label)
  expect(pickupAction(row)).toBe(action)
  btn.mock.calls.find(([text]) => text === label)[1]()
  const [,fields,submit] = c.form.mock.calls[0]
  const editable = fields.filter(f=>!f.displayOnly)
  const verify = action==='verifyPickup'
  expect(editable.map(f=>f.key)).toEqual(verify?['actual']:[])
  if (verify) expect(editable[0]).toMatchObject({value:2.1,min:0.001,step:0.001,required:true})
  submit({station:'无效覆盖',actual:1.9})
  expect(c.act).toHaveBeenCalledWith(action,'dossiers',row.id,
    verify ? {measurementMode:'net',actual:1.9} : {measurementMode:'net'})
})

test('净重登记后须有现场影像、核量意见并完成必要核查才能收水', () => {
  const c=driverContext()
  const row={...station,pickupStage:'已核验',measurementMode:'net',verifiedAmount:1.9}
  expect(meteringActions(c,row)).toBe('上传现场影像')
  const photo={...row,evidence:{photo:true}}
  expect(meteringActions(c,photo)).not.toContain('确认收水')
  const ready={...photo,handoverAt:'09:45'}
  expect(meteringActions(c,{...ready,meterReviewPending:true})).not.toContain('确认收水')
  expect(meteringActions(c,ready)).toBe('确认收水')
  expect(meteringActions({...c,role:'处置员'},ready)).not.toContain('确认收水')
})

test('到厂打卡自动带入同车站序，处置方仍可复查移交差异', () => {
  const c=driverContext()
  c.data={dossiers:[{...station,id:'YW-2',stopIndex:2},{...station,id:'YW-3',tripNo:'CC-2'},station]}
  transferSheet(c,station,true)
  const [,fields,submit]=c.form.mock.calls[0]
  expect(fields.every(f=>f.displayOnly)).toBe(true)
  submit({})
  expect(c.act).toHaveBeenCalledWith('factoryArrival','dossiers',station.id,{manifestIds:['YW-1','YW-2']})
  transferSheet(c,{...station,transferIssues:['漏单 YW-2'],transferList:['YW-1']})
  const [,review,match]=c.form.mock.calls[1]
  expect(review.find(f=>!f.displayOnly)).toMatchObject({key:'manifestIds',value:'YW-1'})
  match({manifestIds:'YW-1，YW-2'})
  expect(c.act).toHaveBeenCalledWith('matchTransfer','dossiers',station.id,{manifestIds:['YW-1','YW-2']})
})

test('同车按可行站序续站，罐容未核、已接单或超核载时不可拼车', () => {
  const initial = { plate: '模拟A', driver: '甲', status: '在线', expiry: '2027-01-01', capacity: 5 }
  const work = { kind: 'pickup', workDay: '2026-12-17', workSlot: '08:00–10:00', waterType: '清洗废水', amount: 3, destination: '东部' }
  const previous = { ...work, status: '待转移', pickupStage: '待接单', plate: initial.plate, driver: initial.driver, amount: 2, tripNo: 'CC-01' }
  function options(other, vehicle = {}) {
    let fields
    const c = { data: { vehicles: [{...initial,...vehicle}], dossiers: [{...previous, ...other}] }, form: (_, inputs) => { fields = inputs } }
    processSheet(c, work, 'dispatchPickup', '确认派车')
    return fields.find(f => f.key === 'plate').options
  }
  expect(options({})).toEqual([])
  expect(options({workSlot:'10:00–11:00'})[0].tripNo).toBeUndefined()
  expect(options({plate:'模拟B'})).toEqual([])
  expect(options({}, {availableFrom:'08:01', availableTo:'18:00'})).toEqual([])
  expect(options({}, {volume:5})).toEqual([])
  const measured = {estimatedVolume:1.9, volumeChecked:true, volumeSource:'量筒记录'}
  expect(options(measured,{volume:1.9})).toEqual([])
  expect(options(measured,{volume:5,availableFrom:'08:00', availableTo:'10:00'})[0].remaining).toBe(3.1)
  expect(options({workSlot:'10:00–11:00'})[0].label).toContain('罐容未核')
  for (const workSlot of ['08:00-10:00','09:00–11:00','上午']) {
    expect(options({...measured,workSlot},{volume:5})[0].tripNo).toBe('CC-01')
  }
  for (const overlap of [{pickupStage:'已接单'}, {amount:2.001}, {waterType:'漂洗废水'}, {shareAllowed:false}]) {
    expect(options({...measured,...overlap},{volume:5})).toEqual([])
  }
})
