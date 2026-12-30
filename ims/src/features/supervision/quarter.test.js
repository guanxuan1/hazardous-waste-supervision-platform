import { expect, test } from 'vitest'
import { totalsFor } from './quarter.js'

test('季度物料按企业与明细编号去重，保留有效零值，缺项不能视为零', () => {
  const line={companyId:'QY-01',lineNo:'1',quarter:'2026年第4季度',process:'清洗',waterType:'清洗废水',minT:0.2,maxT:0.3}
  const second={...line,companyId:'QY-02',minT:0,maxT:0}
  const result=totalsFor([line,line,second,{...second,lineNo:'2',minT:null}])
  expect(result).toHaveLength(2)
  expect(result[0]).toMatchObject({count:1,range:'0.20 至 0.30'})
  expect(result[1]).toMatchObject({count:2,missing:1,range:'待补齐 1 条'})
  expect(totalsFor([second])[0].range).toBe('0.00 至 0.00')
})
