import { btn, esc, fmt, kv, sum } from '../../../components/operations/ui.js'
import { info, tons } from '../components/shared.js'

export const frequency = (r) =>
  r.frequency ? r.recommendation : r.recommendation === '待核对' ? '待核对' : r.recommendation + '（档案）'

const rangeLabel = (v) => v ? fmt(v.low) + '–' + fmt(v.high) + ' 吨' : '样本不足'
const inputs = (rows) => rows?.map((x) => x.batch + ' · ' + x.source + ' / ' + x.recordId).join('、') || '—'

export function showForecast(r, c) {
  const params = c.forecast.parameters
  const t = r.levelTrend
  const inv = r.inventory
  c.modal(
    '测算明细 · ' + r.site,
    kv([
      ['产废企业', r.company],
      ['测算依据', r.reference],
      ['相似点位与相似度', r.peers.map((p) => p.name + ' · ' + fmt(p.score * 100) + '%').join('、') || '—'],
      ['本站签收天数', r.days + ' 天'],
      ['液位', r.level + '%' + (r.urgent ? ' · 已达预警线' : '')],
      ['签收样本', r.history.length + ' 批'],
      ['本站近 28 天签收量', tons(sum(r.own, 'received'))],
      ['历史周均基线', tons(r.baseline)],
      ['下周预测收运量', tons(r.week)],
      ['历史折算范围', rangeLabel(r.rangeT)],
      ['样本支持', r.support],
      ['模型与截止日', c.forecast.model + ' · ' + c.forecast.asOf],
      ['窗口与衰减系数', params ? params.windowDays + ' 天 · ' + params.decay : '—'],
      ['单次参考量', tons(r.typicalT)],
      ['可用最大核载', r.capacityT ? tons(r.capacityT) : '未匹配'],
      ['待安排收运量', tons(r.qty)],
      ['建议频次', frequency(r)],
      ['七日产废参考', inv?.generatedWeekT == null ? '需连续 7 天平衡台账' : tons(inv.generatedWeekT)],
      ['库存倒算产废量', inv?.generatedT == null ? '待核对' : tons(inv.generatedT)],
      ['可信台账依据', inputs(inv?.samples)],
      ['液位预警线', t?.limitPct == null ? '未启用' : t.limitPct + '% · 规则 ' + (params?.levelRuleVersion || '未标版')],
      ['液位监测依据', inputs(t?.samples)],
      ['预计达线日', t?.warningDate || '—'],
      ['预计满罐日', t?.fullDate || '—'],
    ]) +
      info(
        '近 28 天至少有 3 个签收日且近 14 天有签收时，按签收间隔估算收运需求，近期样本权重更高。否则参考最多 3 个同代码点位，综合容量、实验类型和园区。取预测量与待安排量的较大值，按参考单次量与可用核载的较小值估算车次。历史范围取各间隔折算周量的最小值与最大值，不代表预测置信区间。',
      ) +
      (inv ? info('库存倒算采用期末量减期初量，加转移量和自行处置量。' + inv.reason + '。' + t.reason) : '') +
      `<div class="lg-samples">${r.history.map((b) => `<div class="bar">${btn(esc(b.id), () => c.detail(b.id))}${esc(b.date)}<b>${tons(b.received)}</b></div>`).join('')}</div>`,
  )
}

export function decide(c, r) {
  const editor = c.form(
    '周计划 · ' + r.site,
    [
      {
        key: 'decision',
        label: '处理决定',
        type: 'select',
        options: ['采纳', '调整', '不采纳'],
        value: r.suggestion === '待核对' ? '调整' : '采纳',
        required: true,
        hint: '建议 · ' + r.suggestion,
      },
      {
        key: 'rhythm',
        label: '调整后频次',
        type: 'select',
        allowOther: true,
        options: ['每两周 1 车次', ...Array.from({ length: 7 }, (_, i) => '每周 ' + (i + 1) + ' 车次')],
      },
      { key: 'note', label: '处理理由（调整或不采纳必填）', type: 'textarea', hint: r.reference },
    ],
    (values) =>
      c.act('save', 'dossiers', '', {
        ...values,
        kind: 'weekly',
        source: r.id,
      }),
    '记录决定',
  )
  const sync = () => {
    const field = editor.elements.rhythm
    field.required = editor.elements.decision.value === '调整'
    field.disabled = !field.required
    if (field.disabled) field.value = ''
    field.dispatchEvent(new Event('change'))
  }
  editor.elements.decision.onchange = sync
  sync()
}
export function weekHistory(c, r) {
  c.modal(
    '决定记录 · ' + r.site,
    r.records
      .map((p) =>
        kv([
          ['记录', p.id],
          ['决定', p.decision],
          ['时间', p.recorded],
          ['经办账号', p.operator],
          ['改造版号', p.project],
          ['代码', p.code],
          ['测算依据', p.basis],
          ['模型与快照版本', p.model ? p.model + ' · v' + p.version : '—'],
          ...(p.result?.parameters ? [
            ['截止日与衰减系数', p.result.parameters.asOf + ' · ' + p.result.parameters.decay],
            ['历史折算范围', rangeLabel(p.result.rangeT)],
            ['七日产废参考', p.result.inventory?.generatedWeekT == null ? '依据不足' : tons(p.result.inventory.generatedWeekT)],
            ['库存倒算产废量', tons(p.result.inventory?.generatedT)],
            ['预计满罐日', p.result.levelTrend?.fullDate],
          ] : []),
          ['样本明细', p.sampleIds],
          ['周预测', tons(p.week)],
          ['待安排', tons(p.pending)],
          ['建议', p.recommendation],
          ['确认节奏', p.rhythm || '未采纳'],
          ['理由', p.note],
        ]),
      )
      .join(''),
  )
}
