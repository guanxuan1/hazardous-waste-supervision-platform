import { describe, expect, it } from 'vitest'
import { trialReport, needsAttention, proofInfo } from './trial'
import { canVisit } from '../../router/audience'

const date = '2026-12-17'
const scope = { date, span: 1, zone: '东部' }
const company = { id: 'E1', name: '甲', status: '正常', zone: '东部', archiveMissing: [] }
const order = { id: 'YW-01', kind: 'pickup', date, zone: '东部', company: '甲', status: '已处置', evidence: {} }
const report = (data, name = '') =>
  trialReport(
    { companies: [company], batches: [], dossiers: [], alerts: [], ...data },
    scope,
    name,
    date + ' 12:00:00',
  )

describe('试运营分析', () => {
  it('所有岗位均不再提供旧版试运营验收入口', () => {
    for (const role of ['运维员', '企业经办人', '演示管理员', '调度员', '复核员', '访客']) {
      expect(canVisit(role, 'analysis/trial')).toBe(canVisit(role, 'governance/metrics'))
    }
    expect(canVisit('运维员', 'analysis/trial')).toBe(false)
    expect(canVisit('复核员', 'analysis/trial')).toBe(false)
  })
  it('按登记日、辖区和企业归集收水联单并排除旧批次，独立统计在册档案和登记工单', () => {
    const alert = { ...order, id: 'A1', status: '已办结' }
    const r = report(
      {
        companies: [company, { ...company, id: 'E2', name: '乙', archiveMissing: ['phone'] }],
        batches: [{ ...order, id: 'PC-01', kind: undefined }],
        dossiers: [
          { ...order, collected: 0 },
          { ...order, id: 'P2', company: '乙' },
          { ...order, id: 'P3', zone: '西部' },
          { ...order, id: 'P4', status: '已退回' },
          { ...order, id: 'P5', status: '草稿' },
          { ...order, id: 'P6', date: '2026-12-16', received: 1, evidence: { meterReady: true } },
          {
            ...order,
            id: 'YW-1',
            kind: 'pickup',
            received: 1,
            evidence: { meterReady: true, manifestReady: true },
          },
          { ...order, id: 'YW-2', kind: 'filing' },
        ],
        alerts: [
          alert,
          { ...alert, id: 'A2', status: '待补证' },
          { ...alert, id: 'A3', company: '乙' },
          { ...alert, id: 'A4', date: '2026-12-16' },
        ],
      },
      '甲',
    )
    expect(r.items.map((o) => o.id)).toEqual(['YW-01', 'YW-1'])
    expect(r.cards.map((m) => m.key)).toEqual([
      'archive',
      'meter',
      'manifest',
      'proof',
      'review',
      'dispatch',
      'rule',
    ])
    expect(r.cards.slice(0, 5).map((m) => m.base)).toEqual(['1 / 1', '1 / 2', '1 / 1', '0 / 0', '1 / 2'])
    expect(r.cards[1].delta).toContain('-50.0')
    expect(r.daily[0].metric(4).value).toBe('50.0%')
    expect(report({}).cards[2].value).toBe('不适用')
  })
  it('按到期时点核算，区分未到期、时限缺失、迟报与未报', () => {
    const base = { ...order, disposed: 1, disposedAt: '2026-12-16 12:00:00', policy: { hours: 24 } }
    const r = report({
      dossiers: [
        base,
        { ...base, id: 'P2', evidence: { proofAt: date + ' 12:00:00' } },
        { ...base, id: 'P3', disposedAt: '2026-12-16 11:00:00', evidence: { proofAt: date + ' 11:01:00' } },
        { ...base, id: 'P4', disposedAt: '2026-12-16 13:00:00' },
        { ...base, id: 'P5', policy: undefined },
      ],
    })
    expect(r.cards[3].base).toBe('1 / 3')
    expect(r.daily[0].metric(3).excluded.map((o) => o.result)).toEqual(['未到期', '处置时间或时限待核'])
    expect(proofInfo(r.items[2], r.asOf)).toContain('超时 1 分钟')
  })
  it('剔除不完整和倒序时间，按最近秩统计时效，按规则版本去重命中', () => {
    const check = { rule: 'R', version: '1', enabled: true, participates: true, deltaT: 0, conflict: false }
    const base = { ...order, readyAt: date + ' 10:10:00' }
    const r = report({
      dossiers: [
        {
          ...base,
          assignedAt: date + ' 10:15:00',
          observations: [
            { check },
            { check: { ...check, conflict: true } },
            { check },
            { check: { ...check, version: '2' } },
            { check: { ...check, rule: 'B', enabled: false } },
            { check: { ...check, rule: 'C', deltaT: null } },
          ],
        },
        { ...base, id: 'P2', assignedAt: date + ' 10:30:00' },
        { ...base, id: 'P3', assignedAt: date + ' 10:00:00' },
        { ...base, id: 'P4' },
      ],
    })
    const [, , , , , timing, rule] = r.cards
    expect(timing.value).toBe('5.0 分')
    expect(timing.base).toContain('P95 20.0')
    expect(timing.excluded).toHaveLength(2)
    expect(rule.base).toBe('1 / 2')
    expect(rule.excluded).toHaveLength(3)
    expect(rule.rows.filter((row) => needsAttention(rule, row)).map((row) => row.result)).toEqual(['命中'])
  })
})
