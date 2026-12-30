import { expect, it } from 'vitest'
import { formFields } from '../registry/record-fields.js'
import { jurisdictionRows, waterRecord } from './jurisdiction'

const demo = { demoJurisdiction: '东莞市' }
const archive = {
  zone: '西部园区', company: '北部企业', destination: '东部资源再生中心',
  recipient: '西部园区分局', filingOffice: '西部园区分局',
  events: [
    { role: '审批员', organization: '园区监管中心' },
    { role: '处置员', organization: '东部资源再生中心' },
  ],
}

it('演示待办与备案按同一辖区显示，保留法定主体、档案及办理记录', () => {
  const shown = waterRecord(demo, archive)
  expect(shown).toMatchObject({
    zone: '东莞市', company: '北部企业', destination: '东部资源再生中心',
    recipient: '东莞市环境局', filingOffice: '东莞市环境局',
  })
  expect(shown.events.map(e => e.organization)).toEqual(['东莞市环境局', '东部资源再生中心'])
  expect(archive.events[0].organization).toBe('园区监管中心')
  expect(archive.zone).toBe('西部园区')
  expect(archive.filingOffice).toBe('西部园区分局')
  expect(waterRecord({}, archive)).toBe(archive)
})

it('不合并不同园区的原始记录，正式辖区继续由档案提供', () => {
  const companies = [archive, { zone: '其他辖区' }]
  expect(jurisdictionRows(demo, companies).map(row => row.zone)).toEqual(['东莞市', '东莞市'])
  expect(jurisdictionRows({}, companies)).toBe(companies)
  const fields = scope => formFields({ fields: [], statuses: ['正常'] }, {}, { companies }, '', scope)
  const local = fields(demo.demoJurisdiction)
  expect(local.some(field => field.key === 'zone')).toBe(false)
  expect(local.find(field => field.key === 'jurisdiction')).toMatchObject({ displayOnly: true, value: '东莞市' })
  expect(fields().find(field => field.key === 'zone').options).toEqual(['西部园区', '其他辖区'])
})
