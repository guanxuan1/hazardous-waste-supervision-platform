import { expect, test, vi } from 'vitest'
import { approvedProfiles, availableParents, isManifest, missingFiles, nextStep, procedures, requiredFiles } from './records.js'
import { waterKinds, waterPath, waterTitle } from './sections'
import { pickupAction } from '../../workspace/ledger'
import { actionPath } from '../../workspace/water-tasks'
import { processSheet } from './forms.js'

// Only inspect the form schema. The DOM adapter registers browser handlers at import time.
vi.mock('../../../components/operations/ui.js', () => ({}))

test('四端废水标签与岗位及旧链接保持一致', () => {
  const all = ['filing', 'change', 'agreement', 'annual', 'pickup', 'manifest', 'quality', 'monthly', 'outlet']
  for (const role of ['企业经办人', '审批员', '复核员', '核查员', '运维员', '演示管理员']) expect(waterKinds(role)).toEqual(all)
  expect(waterKinds('访客')).toEqual([])
  expect(waterKinds('处置员')).toEqual(['pickup', 'manifest', 'agreement', 'annual', 'outlet'])
  for (const role of ['驾驶员', '调度员']) expect(waterKinds(role)).toEqual(waterKinds('处置员'))
  expect(waterKinds('未授权')).toEqual([])
  expect(waterTitle('驾驶员', 'pickup')).toBe('收水受理')
  expect(waterTitle('处置员', 'pickup')).toBe('收水受理')
  expect(waterPath('调度员', 'pickup')).toBe('outfall/pickup')
  const platform = { type: 'platform', role: '调度员', company: '园区监管中心' }
  expect(waterKinds(platform)).toEqual(all)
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

test('计划须关联有效合同，拉水须关联合同主体一致的已批计划', () => {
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
  expect(nextStep({ ...row, status: '转移中' })).toContain('处理中心核对废水类别和实收量')
})

test('调度和司机待办打开原单，核对证据时只显示当前可办的下一步', () => {
  const row = { kind: 'pickup', id: 'YW-1', mine: true, status: '处理中心确认', taskRole: '处置员' }
  expect(actionPath(row, '调度员')).toBe('outfall/YW-1')
  expect(pickupAction(row)).toBe('reply')
  expect(pickupAction({ ...row, repliedAt: '2026-12-17' })).toBe('approve')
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

test('核验表单独立采集实测值，确认收水只读，接收时仍需独立计量', () => {
  const row = { id: 'YW-1', kind: 'pickup', waterType: '清洗废水', amount: 5, pickupFlowVersion: 2,
    verifiedType: '清洗废水', verifiedAmount: 4.8, verifiedDay: '2026-12-17', verifiedSource: '磅单 01' }
  function formFields(action, record) {
    let fields
    const c = { data: { vehicles: [] }, today: row.verifiedDay, form: (_, inputs) => { fields = inputs } }
    processSheet(c, record, action, action)
    return fields
  }
  const inputs = (fields) => fields.filter(f => !f.displayOnly && f.required).map(f => f.key)
  const measured = ['actualType', 'actualDay', 'actual', 'sourceLabel']
  expect(inputs(formFields('verifyPickup', row))).toEqual(measured)
  const confirmation = formFields('collect', row)
  expect(inputs(confirmation)).toEqual([])
  expect(confirmation.find(f => f.key === 'verifiedAmount')).toMatchObject({ value: 4.8, displayOnly: true })
  expect(inputs(formFields('receive', { ...row, collected: 4.8 }))).toEqual(measured)
  expect(inputs(formFields('collect', { ...row, pickupFlowVersion: undefined }))).toEqual(measured)
})
