import { describe, expect, it } from 'vitest'
import { assess, classification, deviceState, matrix, pending } from './archive-profile.js'

const today = '2026-12-17'
const data = { contracts: [], wastes: [] }
const check = (page, row, role = '访客') => assess({ page, today, data, role }, row)

describe('基础档案核对', () => {
  it('不根据品名或旧代码推断法律属性', () => {
    const waste = { name: '废有机溶剂', code: 'HW06', objectClass: '液态危险废物' }
    expect(classification(waste)).toBe(pending)
    expect(check('wastes', { ...waste, objectClass: pending }).missing).toContain('监管属性')
    expect(classification({ ...waste, classBasis: '已核查' })).toBe('液态危险废物')
    expect(matrix).toHaveLength(6)
    expect(check('sites', { code: waste.code }).warnings).toContain(pending)
  })

  it('零值视为已填，齐备和过期分别统计，访客不核对脱敏证号', () => {
    const company = { name: '甲', type: '产废企业', regionCode: '01', industry: '研发',
      businessScope: '试制', permitExpiry: '2026-12-16', annualLimit: 0, permitScope: '试制废水' }
    const result = check('companies', company)
    expect(result.coverage).toBe('已齐备')
    expect(result.warnings).toContain('许可已过期')
    expect(check('companies', company, '审批员').missing).toContain('统一社会信用代码')
  })

  it('校准到期当日仍有效，在线不代表核查通过', () => {
    const meter = { status: '在线', calibration: '2025-12-17', calibrationExpiry: today }
    expect(deviceState(meter, today)).toBe('待人工核查')
    expect(deviceState({ ...meter, meterReview: '通过' }, today)).toBe('人工核查通过')
    expect(deviceState({ ...meter, meterReview: '通过' }, '2026-12-18')).toBe('校准已过期')
    expect(check('devices', { ...meter, sourceType: '流量' }).missing).toContain('稳定读数窗口（秒）')
    expect(check('devices', { ...meter, sourceType: 'GPS轨迹' }).missing).not.toContain('稳定读数窗口（秒）')
  })

  it('按改造版本及合同生效区间提示核查', () => {
    expect(check('labs', { project: { acceptanceResult: '需整改' } }).warnings).toContain('需整改')
    expect(check('contracts', { effectiveDate: '2026-12-18' }).warnings).toContain('合同尚未生效')
  })
})
