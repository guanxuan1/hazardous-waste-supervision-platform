import { esc, kv } from '../../components/operations/ui.js'

const tonnes = (v) => (v == null ? '待补证' : Number(v).toLocaleString('zh-CN', { maximumSignificantDigits: 8 }) + ' 吨')

function reading(r) {
  const label = [r.name || r.kind, r.source, r.recordId, r.at, r.quality]
  if (r.tonnes != null) label.push(tonnes(r.tonnes))
  if (r.minutes != null) label.push(r.minutes + ' 分钟')
  if (r.uncertaintyM != null) label.push('定位标准不确定度 ' + r.uncertaintyM + ' 米')
  if (r.uncertaintyMinutes != null) label.push('时长标准不确定度 ' + r.uncertaintyMinutes + ' 分钟')
  if (r.ledgerUncertaintyT != null) label.push('差额合成标准不确定度 ' + tonnes(r.ledgerUncertaintyT))
  if (r.uncertaintyT != null) label.push('标准不确定度 ' + tonnes(r.uncertaintyT))
  if (r.kind === 'ledger') {
    label.push('期初 ' + tonnes(r.openingT), '产生 ' + tonnes(r.generatedT), '交接 ' + tonnes(r.transferredT),
      '处理 ' + tonnes(r.treatedT), '期末 ' + tonnes(r.closingT))
  }
  return '<li>' + esc([...label, r.uncertaintyBasis].filter(Boolean).join(' · ')) + '</li>'
}

export function evidenceSummary(pack, title = '查看触发证据包') {
  if (!pack) return ''
  const fields = [
    ['批次', pack.batch],
    ['触发时间', pack.at],
    ['模型', pack.model],
    ['规则与版本', [pack.rule, pack.version].filter(Boolean).join(' · ')],
  ]
  if (pack.snapshotVersion != null) fields.push(['快照版本', 'v' + pack.snapshotVersion])
  if (pack.amountT != null) fields.push(['申报量', tonnes(pack.amountT)])
  if (pack.handoverT != null) fields.push(['交接量', tonnes(pack.handoverT)])
  if (pack.receivedT != null) fields.push(['签收量', tonnes(pack.receivedT)])
  if (pack.deltaT != null) fields.push(['差额', tonnes(pack.deltaT)])
  if (pack.limitT != null) fields.push(['限值', tonnes(pack.limitT)])
  if (pack.ratePct != null) fields.push(['账实偏离率', pack.ratePct + '%'])
  if (pack.lowerPct != null) fields.push(['提示及核查分界', pack.lowerPct + '% / ' + pack.upperPct + '%'])
  if (pack.marginT != null) fields.push(['扩展不确定度', tonnes(pack.marginT)])
  if (pack.trend) fields.push(['历史趋势', pack.trend])
  if (pack.adjustment != null) fields.push(['风险与趋势调整系数', pack.adjustment])
  if (pack.riskSources?.length) fields.push(['高风险工单', pack.riskSources.join('、')])
  if (pack.k) fields.push(['近邻参数', 'K=' + pack.k + ' · 超过 ' + pack.thresholdPct + '% 提示'],
    ['可用样本', pack.sampleSize + ' 批'], ['相对距离', pack.scorePct == null ? '暂不判定' : pack.scorePct + '%'])
  if (pack.grade) fields.push(['分级', pack.grade])
  const comparisons = (pack.comparisons || []).map((p) =>
    '<li>' + esc([p.pair, '差值 ' + tonnes(p.differenceT), '合成标准不确定度 ' + tonnes(p.combinedT),
      '限值 ' + tonnes(p.limitT), p.conflict ? '超限' : '未超限'].join(' · ')) + '</li>',
  )
  const inputs = (pack.readings || []).map(reading)
  for (const item of pack.samples || [])
    inputs.push('<li>' + esc(item.id + ' · ' + item.date + ' · 申报 ' + tonnes(item.amountT) +
      ' · 量差 ' + tonnes(item.distanceT)) + '</li>')
  for (const item of pack.historySamples || [])
    inputs.push('<li>' + esc(item.batch + ' · ' + item.date + ' · 历史偏离率 ' + item.ratePct + '%') + '</li>')
  return `<details class="sv-evidence">
    <summary>${esc(title)}</summary>
    ${kv(fields.filter(([, value]) => value != null && value !== ''))}
    ${pack.conclusion ? '<p>' + esc(pack.conclusion) + '</p>' : ''}
    ${pack.sources?.length ? '<p>来源记录　' + esc(pack.sources.join('、')) + '</p>' : ''}
    ${inputs.length ? '<ul>' + inputs.join('') + '</ul>' : ''}
    ${comparisons.length ? '<ul>' + comparisons.join('') + '</ul>' : ''}
  </details>`
}

export function reviewHistory(r) {
  const reviews = r.reviews || []
  if (!reviews.length) return ''
  const rows = reviews.map((entry) => {
    const fields = [['复核时间', entry.time]]
    if (entry.reviewer || entry.account) fields.push(['复核人', [entry.reviewer, entry.account].filter(Boolean).join(' · ')])
    if (entry.basis) fields.push(['复核依据', entry.basis])
    fields.push(['复核结论', entry.conclusion])
    if (entry.snapshotVersion != null) fields.push(['复核快照', 'v' + entry.snapshotVersion])
    if (entry.receipt) fields.push(['计量复核', entry.receipt])
    if (entry.explanationReview) fields.push(['说明核实与反馈', entry.explanationReview])
    return `<article><h4>${esc(entry.action)}</h4>${kv(fields)}${evidenceSummary(entry.evidencePack)}</article>`
  })
  return `<details class="sv-evidence"><summary>复核记录（${rows.length} 次）</summary>${rows.join('')}</details>`
}
