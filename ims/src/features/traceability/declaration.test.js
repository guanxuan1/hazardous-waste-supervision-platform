import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { declaration, title } from './declaration'
import { makeDocx } from './declaration-docx'

const batch = { id: 'PC-1', company: '甲&乙<公司>', date: '2026-12-17', destination: '处理中心', amount: 8 }
const plan = {
  id: 'A1',
  kind: 'annual',
  parent: 'C1',
  company: batch.company,
  destination: batch.destination,
  year: '2026',
  amount: 95,
  limit: 100,
  status: '通过审核',
  waterType: '有机废水',
  events: [{ action: '年度转移计划 · 审核中', time: '2026-01-02 10:00:00' }],
}
const form = (dossiers) =>
  declaration(batch, { companies: [{ name: batch.company, phone: '***' }], dossiers }, true)

describe('年度计划申报表', () => {
  it('无唯一年度计划时不套用批次申报量、业务日期和脱敏电话', () => {
    for (const docs of [[], [{ ...plan, status: '草稿' }], [plan, { ...plan, id: 'A2' }]]) {
      const { rows, source } = form(docs)
      expect(rows[7][1].text).toBe('')
      expect(rows[11][1].text).not.toContain('2026')
      expect(rows[3][3].text).toBe('')
      expect(source).toContain('未匹配唯一年度计划')
    }
  })

  it('按企业、年度和去向匹配并区分合同、批复量和申报时间', () => {
    const { rows } = form([
      plan,
      { ...plan, year: '2025' },
      { ...plan, destination: '另一中心' },
      { ...plan, company: '丙' },
      { id: 'C1', kind: 'agreement', company: batch.company },
    ])
    expect(rows[5][1].text).toContain('☑ 有机废水')
    expect(rows[7][1].text).toBe('95')
    expect(rows[8][1].text).toContain('☑ 否')
    expect(rows[9][1].text).toContain('☑ 是')
    expect(rows[11][1].text).toBe('2026 年 01 月 02 日')
  })

  it('下载保留预览的合并单元格和来源，特殊字符写入为文本', () => {
    const sheet = form([plan])
    const xml = strFromU8(unzipSync(makeDocx(sheet))['word/document.xml'])
    expect(xml.match(/w:eastAsia="Microsoft YaHei"/g)).toHaveLength(xml.match(/<w:r>/g).length)
    expect(xml).toContain(title)
    expect(xml).toContain('甲&amp;乙&lt;公司&gt;')
    expect(xml).toContain(sheet.source)
    expect(xml.match(/<w:tr>/g)).toHaveLength(12)
    expect(sheet.rows.every((row) => row.reduce((sum, c) => sum + c.span, 0) === 4)).toBe(true)
  })
})
