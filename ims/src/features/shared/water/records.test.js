import { expect, test } from 'vitest'
import { approvedProfiles, availableParents, isManifest, missingFiles, nextStep, procedures, requiredFiles } from './records.js'
import { waterKinds, waterPath, waterTitle } from './sections'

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
