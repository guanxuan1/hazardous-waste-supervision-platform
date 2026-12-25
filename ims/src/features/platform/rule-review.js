import { btn, esc, kv, tag } from '../../components/operations/ui.js'
import { field, note, listHistory } from '../shared/record-controls.js'

export const coefficient = '产废强度系数'
export const limits = '动态偏离阈值'
const builtIn = ['GZ-2612-001', 'GZ-2612-002']
const pilotResult = (p) => p.pilot && p.pilot.sample + ' → ' + p.pilot.result + ' · ' + p.pilot.basis

export function threshold(r) {
  if (r.type === coefficient && r.lower != null) return r.lower + ' – ' + r.upper + ' kg/kg'
  if (r.type === limits && r.warnPct != null) return r.warnPct + '% / ' + r.reviewPct + '%'
  return r.value == null ? '待发布' : [r.value, r.unit].join(' ')
}

function revisionFields(c) {
  return [
    field('version', '新版本号', 'text', '', { maxlength: 40, hint: '规则内唯一，回滚也需要新版本。' }),
    field('report', '关联测试报告编号'),
    field('validFrom', '生效日期', 'date', c.today, { max: c.today }),
    field('validUntil', '有效期至', 'date', '', { min: c.today, hint: '演示业务日 ' + c.today }),
    note('变更原因'),
  ]
}

function specialFields(c, r) {
  const number = (k, label, base = '', max = 100000000) =>
    field(k, label, 'number', r[k] ?? base, { min: 0, max })
  if (r.type === coefficient)
    return [
      field('industry', '行业', 'text', r.industry),
      field('process', '工艺或实验类型', 'text', r.process),
      field('reagent', '试剂品类', 'text', r.reagent, {
        options: [...new Set(c.data.reagents.map((x) => x.name))], allowOther: true,
        hint: '与试剂台账的品名一致。',
      }),
      field('unit', '单位基准', 'select', 'kg/kg', { options: [{ value: 'kg/kg', label: 'kg 产废量 / kg 试剂' }] }),
      number('lower', '系数下限'),
      number('upper', '系数上限'),
      field('sampleSource', '样本来源及样本编号', 'text', r.sampleSource),
      number('confidence', '置信水平（%）', '', 100),
      field('conditions', '适用条件', 'text', r.conditions, { full: true }),
    ]
  if (r.type === limits)
    return [
      number('warnPct', '提示界限（%）', 10, 100),
      number('reviewPct', '核查界限（%）', 30, 100),
      number('coverageFactor', '覆盖因子', 2, 10),
      number('riskFactor', '风险调节系数（0 至 1，须大于 0）', 0.9, 1),
      number('trendFactor', '趋势调节系数（0 至 1，须大于 0）', 0.95, 1),
      field('demoUsage', '参数用途', 'text', '演示参数，需经过标定和复核。', { displayOnly: true }),
    ]
  return [number('value', '阈值'), field('unit', '单位', 'text', r.unit, { displayOnly: builtIn.includes(r.id) })]
}

export function propose(c, type, r = { type }) {
  const logic = {
    [coefficient]: '按试剂消耗量与上下限计算理论产废量区间',
    [limits]: '结合计量不确定度、风险等级和历史趋势核对偏离',
    '暂存监测': '液位达到阈值提醒',
    '计量偏差': '交接与签收差额的绝对值超过阈值提醒',
  }
  const fields = [
    field('name', '规则名称', 'text', r.name, { displayOnly: !!r.id }),
    field('status', '发布后状态', 'select', r.status === '停用' ? '停用' : '启用', { options: ['启用', '停用'] }),
    field('scope', '适用对象', 'text', r.scope),
    field('inputs', '输入字段', 'text', r.inputs),
    ...specialFields(c, r),
    field('logic', '计算逻辑', 'text', r.logic || logic[type], { full: true }),
    field('basis', '依据来源', 'text', r.basis, { full: true }),
    ...revisionFields(c),
  ]
  c.form((r.id ? '申请变更' : '新增') + ' · ' + type, fields,
    (values) => c.act('propose', 'rules', r.id || '', {
      ...values, type, name: r.name || values.name, unit: builtIn.includes(r.id) ? r.unit : values.unit,
    }), '提交审批')
}

function facts(p) {
  const items = [
    ['规则编号', p.id], ['版本', p.version], ['运行状态', p.status], ['场景', p.type],
    ['适用对象', p.scope || p.type], ['输入字段', p.inputs], ['计算逻辑', p.logic], ['阈值', threshold(p)],
    ['依据来源', p.basis], ['测试报告', p.report], ['生效日期', p.validFrom], ['有效期至', p.validUntil],
  ]
  if (p.type === coefficient)
    items.push(['行业', p.industry], ['工艺或实验', p.process], ['试剂品类', p.reagent], ['单位基准', p.unit],
      ['样本来源', p.sampleSource], ['置信水平', p.confidence + '%'], ['适用条件', p.conditions])
  if (p.type === limits)
    items.push(['覆盖因子', p.coverageFactor], ['风险调节系数', p.riskFactor], ['趋势调节系数', p.trendFactor])
  items.push(['前一版本', p.previousVersion || '无'], ['回滚来源', p.rollbackFrom || '无'])
  for (const [label, actor, time, detail] of [
    ['提交', p.submittedBy, p.submittedAt, p.changeNote],
    ['审批', p.reviewer, p.reviewedAt, p.reviewNote],
    ['灰度', p.pilotBy, p.pilotAt, pilotResult(p)],
    ['评估', p.evaluator, p.evaluatedAt, p.verdict + ' · ' + p.evaluation],
    ['发布', p.publisher, p.publishedAt, p.publishNote],
  ]) {
    if (actor) items.push([label + '人及时间', actor + ' · ' + time], [label + '记录', detail])
  }
  return kv(items)
}

function act(c, r, action, label, fields, style = 'primary compact') {
  return btn(label, () => c.form(label + ' · ' + r.pending.version, [
    field('summary', '变更内容', 'text', r.name + ' · ' + threshold(r.pending) + ' · ' + r.pending.status,
      { displayOnly: true, full: true }),
    ...fields,
  ], (values) => c.act(action, 'rules', r.id, values), label), style)
}

export function controls(c, r) {
  if (!r.pending) {
    return c.can('运维员') ? btn('申请变更', () => propose(c, r.type, r), 'compact') : ''
  }
  if (r.flowState === '待审批' && c.can('审批员')) {
    if (r.pending.submittedBy === c.current?.account) return '<small>请由其他审批员独立审批</small>'
    return act(c, r, 'approve', '审批通过', [note('评审意见')]) +
      act(c, r, 'reject', '退回', [note('退回原因')], 'compact')
  }
  if (r.flowState === '待灰度' && c.can('运维员')) {
    const sample = r.type === coefficient ? '样例消耗量（kg）'
      : r.type === limits ? '基准绝对偏离率（%）' : '样例读数（' + r.pending.unit + '）'
    return act(c, r, 'pilot', '灰度试算', [
      field('sample', sample, 'number', '', { min: 0, hint: '仅验证候选阈值，不写入批次或生成工单。' }),
      note('样例来源及预期'),
    ])
  }
  if (r.flowState === '待评估' && c.can('复核员')) {
    return act(c, r, 'evaluate', '评估', [
      field('result', '灰度结果', 'textarea', pilotResult(r.pending), { displayOnly: true }),
      field('verdict', '评估结果', 'select', '', { options: ['通过', '不通过'] }), note('评估依据'),
    ])
  }
  if (r.flowState === '待发布' && c.can('运维员')) {
    return act(c, r, 'publish', '发布归档', [
      field('decision', '评估依据', 'textarea', r.pending.evaluation, { displayOnly: true }), note('发布说明'),
    ])
  }
  return ''
}

function archived(c, r, past) {
  const canRestore = past.releaseState === '已发布' && past.version !== r.version &&
    past.status !== '待配置' && !r.pending && c.can('运维员')
  const rollback = canRestore ? btn('提请回滚', () => c.form('回滚至 ' + past.version, [
    field('old', '沿用历史参数', 'text', r.name + ' · ' + threshold(past) + ' · ' + past.status, { displayOnly: true }),
    ...revisionFields(c),
  ], (values) => c.act('rollback', 'rules', r.id, { ...values, rollbackFrom: past.version }), '提交审批')) : ''
  return '<details><summary>' + esc([past.version, past.releaseState, past.publishedAt || past.submittedAt].filter(Boolean).join(' · ')) +
    '</summary>' + facts(past) + rollback + '</details>'
}

export function ruleDetails(c, r) {
  const p = r.pending
  const prior = [...(r.versions || [])].reverse().filter((v) => v.version !== r.version)
  const withdraw = p && c.can('运维员') ? act(c, r, 'withdraw', '撤回申请', [note('撤回原因')], 'ghost compact') : ''
  c.modal('规则版本与依据', '<div class="stack"><div class="bar"><h3>' + esc(r.name) + '</h3>' +
    tag(r.flowState || r.status) + '</div>' +
    (p ? '<h3>候选版本 · ' + esc(r.flowState) + '</h3>' + facts(p) : '') +
    '<div class="flex">' + controls(c, r) + withdraw + '</div>' +
    (r.version ? '<h3>当前版本</h3>' +
      (!r.releaseState ? '<small>历史演示配置，未记录的评审信息留空。</small>' : '') + facts(r)
      : '<small>尚未发布。</small>') +
    (prior.length ? '<h3>历史归档</h3>' + prior.map((past) => archived(c, r, past)).join('') : '') +
    (r.events?.length ? '<h3>办理记录</h3>' + listHistory(r.events) : '') +
    '</div>')
}
