import { btn, esc, kv, tag } from '../../components/operations/ui.js'
import { canVisit } from '../../router/audience'
import { field, note } from '../shared/record-controls.js'
import { activeCoefficients } from '../workspace/regulation.js'

const ton = n => n == null ? '—' : Number(n).toLocaleString('zh-CN', { maximumSignificantDigits: 9 }) + ' 吨'
const pct = n => n == null ? '基数非正，不计算' : Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 6 }) + '%'

function available(c, b) {
  const pairs = []
  for (const r of c.data.reagents) {
    if (r.status !== '正常' || r.company !== b.company || r.site !== b.site || r.date !== b.date) continue
    const used = c.data.batches.flatMap(x => x.observations || [])
      .filter(o => o.reagentId === r.id).reduce((sum, o) => sum + Number(o.usageKg), 0)
    const left = Math.round((r.usage - used) * 1000) / 1000
    if (left <= 0) continue
    for (const rule of activeCoefficients(c, r.name)) {
      if (rule.validFrom > b.date || rule.validUntil < b.date) continue
      pairs.push({ r, rule, left })
    }
  }
  return pairs
}

function applyRule(c, b, pairs) {
  const options = pairs.map(({r, rule, left}, i) => ({
    value: String(i),
    label: r.id + ' · ' + r.name + ' · 可分摊 ' + left + ' kg · ' + rule.industry + ' / ' + rule.process +
      ' · ' + rule.lower + '–' + rule.upper + ' kg/kg · ' + rule.id + ' / ' + rule.version,
  }))
  const fields = [
    field('pair', '台账与适用系数', 'select', '0', { options, full: true }),
    field('conditions', '适用条件与有效期', 'text', '', { displayOnly: true, full: true }),
    field('usageKg', '本批试剂消耗量（kg）', 'number', '', { min: 0.001, step: 0.001 }),
    field('at', '实际消耗时间', 'datetime-local', '', { step: 1 }),
    field('source', '来源系统'), field('recordId', '源记录号'),
    note('适用行业、工艺及分摊依据'),
  ]
  c.form('按批次分摊试剂 · ' + b.id, fields, async ({pair, ...values}) => {
    const { r, rule } = pairs[Number(pair)]
    await c.act('collect', 'batches', b.id, { ...values, kind: 'reagent', reagentId: r.id,
      coefficientId: rule.id, coefficientVersion: rule.version, industry: rule.industry, process: rule.process })
  }, '保存并核算')
  const controls = document.querySelector('#editor').elements
  const refresh = () => {
    const {rule, left} = pairs[Number(controls.pair.value)]
    controls.conditions.value = rule.conditions + ' · ' + rule.validFrom + ' 至 ' + rule.validUntil + ' · 置信水平 ' + rule.confidence + '%'
    controls.usageKg.max = left
  }
  controls.pair.onchange = refresh
  refresh()
}

function coefficientView(c, {batch, checks, observations}) {
  const pairs = c.can('企业经办人') ? available(c,batch) : []
  const range = checks.intensity
  const items = observations.filter(o => o.kind === 'reagent').map(o => {
    const r = o.coefficientSnapshot
    const x = o.check
    return '<details><summary>' + esc(o.reagentId + ' · ' + o.reagent + ' · ' + o.usageKg + ' kg') + '</summary>' +
      (x ? kv([
        ['系数规则', x.rule + ' / ' + x.version], ['行业与工艺', x.industry + ' / ' + x.process],
        ['单位系数', x.lower + '–' + x.upper + ' kg/kg'], ['置信水平', x.confidence + '%'],
        ['本项区间', ton(x.lowerT) + ' 至 ' + ton(x.upperT)], ['当时申报量', ton(x.amountT)],
        ['试剂来源', o.source + ' / ' + o.recordId], ['分摊依据', o.note || '—'],
        ...(r ? [['样本来源', r.sampleSource], ['适用条件', r.conditions],
          ['评审与有效期', r.reviewer + ' · ' + r.validFrom + ' 至 ' + r.validUntil]] : []),
      ]) : '<small>历史台账系数，仅供估算。</small>') + '</details>'
  })
  return '<div class="bar"><h3>产废强度校验</h3>' +
    (pairs.length ? btn('分摊试剂并核算', () => applyRule(c,batch,pairs), 'compact primary') :
      canVisit(c.current ?? c.role, 'rules') ? btn('查看系数规则', () => { c.close(); c.go('rules') }, 'compact') : '') + '</div>' +
    kv([['本批分摊', range.governed + ' / ' + range.rows + ' 条已匹配'],
      ['已分摊理论区间', range.lowerT == null ? '待补齐' : ton(range.lowerT) + ' 至 ' + ton(range.upperT)],
      ['申报量', ton(batch.amount)], ['核对结果', range.conclusion]]) + items.join('') +
    '<small>按已分摊消耗量乘生效系数区间，合计后换算为吨。请先核对分摊是否完整。' +
    (c.can('企业经办人') && !pairs.length ? '当前没有同时符合企业、点位、业务日、余量和生效系数的试剂台账。' : '') +
    '</small>'
}

function audit(item) {
  const x = item.check
  if (!x) return ''
  const samples = (x.historySamples || []).map(s => s.batch + ' · ' + pct(s.ratePct)).join('，')
  return '<details><summary>' + esc(item.source + ' / ' + item.recordId + ' · ' + (x.grade || '历史记录') + ' · ' +
    x.rule + ' / ' + x.version) + '</summary>' + kv([
      ['模型与快照', x.model + (x.snapshotVersion == null ? '' : ' · v' + x.snapshotVersion)],
      ['采集时间', item.at], ['判定时间', x.at || item.recordedAt], ['来源', (x.sources || []).join('，')],
      ['校验说明', x.conclusion || '历史规则'],
      ...(x.trend ? [['风险及趋势', (x.highRisk ? '同企业有高风险工单' : '无高风险加权') + ' · ' + x.trend]] : []),
      ...(samples ? [['历史样本', samples]] : []),
      ...(x.riskSources?.length ? [['风险工单', x.riskSources.join('、')]] : []),
      ...(item.kind === 'ledger' ? [['期初 / 产生', ton(item.openingT) + ' / ' + ton(item.generatedT)],
        ['转出 / 处理', ton(item.transferredT) + ' / ' + ton(item.treatedT)],
        ['实存', ton(item.closingT)], ['扩展不确定度', ton(x.marginT)], ['标定依据', item.uncertaintyBasis || '待标定']] : []),
    ]) + '</details>'
}

export function reviewView(c, result) {
  const rows = result.observations.filter(o => o.kind === 'ledger' && o.check)
  const x = rows.at(-1)?.check
  const meters = result.observations.filter(o => ['flow','scale','level'].includes(o.kind) && o.check)
  return '<section class="trace-review stack">' + coefficientView(c, result) +
    '<div class="bar"><h3>库存账实偏离</h3>' + tag(x?.grade || '待登记') + '</div>' +
    '<small>账面应结 = 期初 + 产生 − 本批交接 − 内部处理。偏离率 =（账面应结 − 实存）÷ 账面应结。按绝对值分级。</small>' +
    (x ? kv([['账面应结', ton(x.expectedT)], ['实存量', ton(x.closingT)], ['差额', ton(x.deltaT)],
      ['偏离率', pct(x.ratePct)], ['判定依据', x.tuned ? '动态阈值 · 演示' : '试运行基准'],
      ['提示 / 核查上限', x.lowerPct == null ? '历史规则' : pct(x.lowerPct) + ' / ' + pct(x.upperPct)]]) +
      '<div class="hint">' + esc(x.conclusion || '历史台账保留原判定') + '</div>' : '') +
    rows.reverse().map(audit).join('') +
    (meters.length ? '<details><summary>计量校验记录 · ' + meters.length + ' 条</summary>' +
      meters.reverse().map(audit).join('') + '</details>' : '') + '</section>'
}
