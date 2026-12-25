import { anomalyThreshold, lastInventory } from './measurement-checks.js'
import { esc, delta, fmt, pct } from '../../components/operations/ui.js'
import { card, deck, facts, feature } from '../shared/record-cards.js'
import { weights } from '../shared/weights.js'

export function inspectionCards(c, actions) {
  return deck(c, '任务卡', 'ClipboardCheck', (r) =>
    card(c, r, {
      title: r.company,
      sub: r.name,
      tone: r.status === '已完成' ? 'teal' : r.status === '检查中' ? 'violet' : 'blue',
      body:
        feature('UserRound', '检查人员', r.owner, r.zone) +
        `<p class="task-notes">${esc(r.note || '暂无现场记录')}</p>`,
      actions: actions(r),
    }),
  )
}

export function theoryCards(c, actions) {
  return deck(c, '核算卡', 'Scale', (r, all) =>
    card(c, r, {
      title: r.name,
      sub: r.company,
      status: r.count ? '有试剂记录' : '缺少记录',
      tone: r.count ? 'blue' : 'amber',
      body:
        weights(
          { ...r, theory: r.count ? r.theory : null },
          [
            ['理论', 'theory'],
            ['申报', 'real'],
          ],
          all,
        ) +
        facts([
          ['试剂记录', r.count + ' 条'],
          ['申报减理论', r.count ? fmt(r.real - r.theory) + ' 吨' : '—'],
        ]),
      actions: actions(r),
    }),
  )
}

export function measurementTone(flag) {
  if (flag === '交接签收偏差' || flag === '申报量异常线索') return 'amber'
  if (flag === '待签收校验' || flag === '样本不足') return 'blue'
  return 'teal'
}

function sampleEvidence(r) {
  const distance = r.score == null ? '样本不足' : (r.score * 100).toFixed(1) + '%'
  const sample = '同代码历史样本 ' + r.peers + ' 批' + (r.peers < 3 ? '，至少需 3 批' : '')
  const verdict = r.score == null ? '暂不判定' : r.score > anomalyThreshold ? '超出，需人工核实' : '未超出'
  return (
    feature('ScanLine', '第 3 近邻相对距离', distance, sample) +
    facts([
      ['申报量', fmt(r.amount) + ' 吨'],
      ['判定阈值 35%', verdict],
    ])
  )
}

export function measurementCards(c, actions) {
  const anomalies = c.page === 'anomalies'
  return deck(c, anomalies ? '样本卡' : '计量卡', 'Scale', (r, all) => {
    const gap = delta(r)
    const ledger = lastInventory(r)
    const cross = c.page === 'cross'
    const conflict = cross ? r.evidence?.conflict : !anomalies && ledger?.conflict
    const body = anomalies
      ? sampleEvidence(r)
      : weights(
          r,
          [
            ['申报', 'amount'],
            ['交接', 'handover'],
            ['签收', 'received'],
            ...(c.page === 'cross' ? [['处置', 'disposed']] : []),
          ],
          all,
        ) +
        facts([
          ['交接减签收', gap == null ? '—' : fmt(gap) + ' 吨'],
          ['交签偏差率', pct(r)],
          ...(cross
            ? [['五源有效', (r.evidence?.validSources ?? 0) + ' / 5'],
              ['三源比对', conflict ? '冲突待复核' : r.evidence?.calibrated ? '未超限' : '待补证']]
            : [['库存偏离率', ledger?.ratePct == null ? '—' : ledger.ratePct + '%'],
              ['库存分级', r.ledgerGrade]]),
        ])
    return card(c, r, {
      title: r.company,
      sub: r.code + ' · ' + r.waste,
      status: conflict ? (cross ? '计量冲突' : ledger.grade) : r.flag,
      tone: conflict ? 'amber' : measurementTone(r.flag),
      body,
      foot: esc(r.date),
      actions: actions(r),
    })
  })
}
