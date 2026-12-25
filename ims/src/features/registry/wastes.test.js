import { expect, test } from 'vitest'
import { formFields } from './record-fields.js'
import { categories, categoryRows, isHistorical, wastes } from './water-categories.js'

const expected = ['有机废水', '酸碱废水', '重金属类废水', '含油废水', '其他']
const legacy = { category: '旧类别', code: 'old' }

test('五类按申报表顺序标明平台分类代码，不生成业务记录', () => {
  expect(categories).toEqual(expected)
  const rows = categoryRows([legacy])
  expect(rows.map(r => r.category)).toEqual(expected)
  expect(rows.map(r => r.categoryCode)).toEqual(['FS-01', 'FS-02', 'FS-03', 'FS-04', 'FS-05'])
  expect(rows.every(r => !r.codes && !r.count)).toBe(true)
})

test('只按登记类别汇总代码，历史数据不归入其他', () => {
  const rows = [legacy, { category: '有机废水', code: 'a', status: '启用' },
    { category: '有机废水', code: 'b', status: '停用' }, { category: '其他', code: 'c' }]
  expect(rows.filter(isHistorical)).toEqual([legacy])
  expect(categoryRows(rows)[0]).toMatchObject({ categoryCode: 'FS-01', codes: 'a、b', count: 2, active: 1 })
  expect(categoryRows(rows)[4].codes).toBe('c')
})

test('新增和筛选仅使用五类，编辑历史记录保留原值', () => {
  const field = row => formFields(wastes, row, { wastes: [legacy] }).find(f => f.key === 'category')
  for (const category of ['', ...expected]) {
    expect(field({ category })).toMatchObject({ value: category, required: true })
    expect(field({ category }).options.map(o => o.value)).toEqual(expected)
    expect(field({ category }).options.map(o => o.label)).toEqual(expected.map((name, i) => name + ' · FS-0' + (i + 1)))
    expect(field({ category }).allowOther).toBeFalsy()
  }
  expect(field(legacy).value).toBe('旧类别')
  expect(field(legacy).options[0]).toEqual({ label: '旧类别', value: '旧类别' })
})
