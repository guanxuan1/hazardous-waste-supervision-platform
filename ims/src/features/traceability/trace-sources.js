import { btn, esc } from '../../components/operations/ui.js'
import { isDemo, canCollect, collectButton } from './demo-pc.js'
import { field, note } from '../shared/record-controls.js'

const tonnes = (value) => Number(value).toLocaleString('zh-CN', { maximumSignificantDigits: 8 }) + ' 吨'
const binary = (key, label) => field(key, label, 'select', '', { options: ['是', '否'] })

function collect(c, { task, batch }, { name, kind }) {
  const meter = ['scale', 'flow', 'level'].includes(kind)
  const volume = kind === 'flow' || kind === 'level'
  const fields = [
    field('source', '来源系统或设备编号'),
    field('recordId', '源记录号'),
    field('at', '采集时间', 'datetime-local', '', {
      step: 1,
      hint: kind === 'monitor' ? '连续三天同源有效读数可估算液位趋势，按快照业务日回看。'
        : kind === 'gps' ? '须在交接与签收之间' : '交接前后 30 分钟内有效',
    }),
    field('calibratedUntil', '设备校准有效期', 'date'),
    binary('online', '采集时在线'),
  ]
  if (kind === 'monitor') fields.push(field('levelPct', '点位液位（%）', 'number', '', { min: 0, max: 100 }))
  if (kind === 'gps') {
    fields.push(
      binary('drift', '有定位漂移'),
      field('lat', '纬度', 'number', '', { min: -90, max: 90 }),
      field('lon', '经度', 'number', '', { min: -180, max: 180 }),
    )
  }
  if (volume || kind === 'duration') fields.push(binary('pumpInterrupted', '泵送中断'))
  if (kind === 'duration') fields.push(field('minutes', '现场作业时长（分钟）', 'number', '', { min: 0, max: 1440 }))
  if (kind === 'gps' || kind === 'duration') {
    const gps = kind === 'gps'
    fields.push(
      field(gps ? 'uncertaintyM' : 'uncertaintyMinutes', gps ? '定位标准不确定度（米）' : '时长标准不确定度（分钟）',
        'number', '', { required: false, min: 0 }),
      field('uncertaintyBasis', '标定依据', 'text', '', { required: false, hint: '与不确定度同时登记，未标定时留空。' }),
    )
  }
  if (kind === 'level') fields.push(binary('postureOk', '车辆姿态正常'))
  if (meter) {
    fields.push(
      binary('stable', '读数处于稳定窗口'),
      field('value', volume ? '实测净体积（m³）' : '实测净重（吨）', 'number', '', { min: 0 }),
    )
    if (volume) {
      fields.push(field('densityKgM3', '密度（kg/m³）', 'number', '', { min: 0 }), field('basis', '换算依据'))
    }
    fields.push(
      field('uncertaintyT', '标准不确定度（吨）', 'number', '', { min: 0, required: false }),
      field('uncertaintyBasis', '标定依据', 'text', '', {
        required: false,
        hint: '未标定时两项均留空，仅作差额试算。',
      }),
    )
  }
  fields.push(note('登记说明（仅使用演示数据）'))
  c.form('补录' + name + ' · ' + batch.id, fields, async (values) => {
    for (const key of ['online', 'drift', 'pumpInterrupted', 'postureOk', 'stable']) {
      if (key in values) values[key] = values[key] === '是'
    }
    if (meter) values.unit = volume ? 'm3' : 't'
    for (const key of ['uncertaintyT', 'uncertaintyM', 'uncertaintyMinutes']) {
      if (values[key] === '') delete values[key]
    }
    if (values.uncertaintyBasis && !values.uncertaintyT && !values.uncertaintyM && !values.uncertaintyMinutes)
      throw Error('请同时填写标准不确定度与标定依据')
    await c.act('collect', 'batches', batch.id, { ...values, ...(kind === 'monitor' ? {} : { task }), kind })
  }, '登记证据')
}

function recordLedger(c, batch) {
  const fields = [
    field('source', '台账来源'),
    field('recordId', '源记录号'),
    field('at', '采集时间', 'datetime-local', '', { step: 1 }),
    field('transferred', '本批交接量（吨）', 'text', batch.handover, {
      displayOnly: true, hint: '对应批次业务日 ' + batch.date + '。系统按实际交接量核对。'
    }),
    ...[['openingT','期初'], ['generatedT','产生'], ['treatedT','内部处理'], ['closingT','期末']].map(
      ([key, label]) => field(key, label + '（吨）', 'number', '', { min: 0, step: 0.001 })),
    field('ledgerUncertaintyT', '账实差额合成标准不确定度（吨）', 'number', '', { min: 0, required: false }),
    field('uncertaintyBasis', '不确定度依据', 'text', '', { required: false, hint: '未标定时两项留空，按试运行基准分级。' }),
    note('台账依据（仅使用演示数据）'),
  ]
  c.form('登记库存台账 · ' + batch.id, fields, (values) => {
    if (values.ledgerUncertaintyT === '') delete values.ledgerUncertaintyT
    return c.act('collect', 'batches', batch.id, { ...values, day: batch.date, kind: 'ledger' })
  }, '登记台账')
}

export function forecastInputs(c, result) {
  const { batch } = result
  const inputs = []
  if (c.can('运维员', '企业经办人'))
    inputs.push(btn('补录点位液位', () => collect(c, result, { name: '点位液位', kind: 'monitor' }), 'compact'))
  if (batch.handover != null && c.can('企业经办人'))
    inputs.push(btn('登记库存台账', () => recordLedger(c, batch), 'compact'))
  const content = inputs.length ? '<div class="flex">' + inputs.join('') + '</div>' : ''
  return content && isDemo(c,batch) && !result.evidence.missing.includes('产废监测')
    ? '<details><summary>手动补充监测与台账</summary>'+content+'</details>' : content
}

export function fiveSourcePanel(c, result) {
  const report = result.checks.fiveSources
  if (!report) return ''
  const batch = c.data?.batches?.find(b=>b.id===result.batch.id) || {...result.batch, evidence:result.evidence}
  const quick = canCollect(c,batch)
  const mayRecord = result.batch.handover != null && result.task && c.can('驾驶员', '运维员')
  const rows = report.sources.map((s) => {
    const r = s.reading
    const value = r?.tonnes != null ? tonnes(r.tonnes) : r?.minutes != null ? r.minutes + ' 分钟' : ''
    const details = [r?.simulated ? '模拟采集' : '', s.usage, r?.source, r?.recordId, value, r?.at?.replace('T', ' ')]
    if (s.kind === 'gps' && r?.lat != null && r?.lon != null) details.push('纬度 '+r.lat, '经度 '+r.lon)
    if (r?.tonnes != null) details.push(r.uncertaintyT == null ? '待标定' : '标准不确定度 ' + tonnes(r.uncertaintyT), r.uncertaintyBasis)
    if (r && ['gps', 'duration'].includes(s.kind)) {
      const u = r.uncertaintyM ?? r.uncertaintyMinutes
      details.push(u == null ? '不确定度待标定' : '标准不确定度 ' + u + (s.kind === 'gps' ? ' 米' : ' 分钟'), r.uncertaintyBasis)
    }
    return '<div class="' + (s.valid ? 'complete' : '') + '"><b>' + esc(s.name + ' · ' + s.quality) +
      '</b><small>' + esc(details.filter(Boolean).join(' · ')) + '</small>' +
      (mayRecord && !c.demoPc ? btn('补录' + s.name, () => collect(c, result, s), 'ghost compact') : '') + '</div>'
  })
  const comparisons = report.comparisons.map((p) =>
    '<div class="hint' + (p.conflict ? ' warning' : '') + '">' +
    esc([p.pair, '差值 ' + tonnes(p.differenceT), '合成标准不确定度 ' + tonnes(p.combinedT),
      '限值 ' + tonnes(p.limitT), p.conflict ? '超限待复核' : '未超限'].join(' · ')) + '</div>')
  const manual = mayRecord && c.demoPc ? '<details><summary>手动补录或复核读数</summary><div class="flex">'+
    report.sources.map(s=>btn('补录'+s.name,()=>collect(c,result,s),'ghost compact')).join('')+'</div></details>' : ''
  return '<h3>五源可信状态　' + esc(result.evidence.validSources) + ' / 5</h3>' +
    (quick ? '<div class="bar hint">按交接量和产废点坐标补齐缺测项，已有读数保留。'+collectButton(c,batch)+'</div>' : '') +
    manual +
    '<div class="trace-grid">' + rows.join('') + '</div>' +
    '<p>' + esc(report.conclusion + ' · ' + result.checks.model) + '</p>' +
    '<small>演示比对假定三类重量来源独立，取覆盖因子 ' + esc(report.coverageFactor) +
    '，复核阈值调节系数 ' + esc(report.adjustment ?? 1) + '。定位和作业时长仅作辅助证据。异常需人工复核。</small>' + comparisons.join('') +
    (result.evidence.missing.length ? '<p class="hint warning">闭环待核　' +
      esc(result.evidence.missing.join('、')) + '</p>' : '')
}
