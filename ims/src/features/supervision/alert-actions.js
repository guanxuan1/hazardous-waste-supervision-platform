import { btn, form, icon } from '../../components/operations/ui.js'
import { field, note, reviewer, inspectorNames } from '../shared/record-controls.js'

export function raise(c, b) {
  const org = c.data.companies.map((r) => r.name)
  form(
    '登记预警',
    [
      field('company', '关联单位', 'select', b?.company, { options: b ? [b.company] : org }),
      field('type', '预警类型', 'select', b ? '计量待核实' : '', {
        allowOther: true,
        options: ['计量待核实', '设备离线', '暂存液位超限', ...c.data.alerts.map((r) => r.type)],
      }),
      field('level', '风险等级', 'select', '中风险', { options: ['低风险', '中风险', '高风险'] }),
      field('reason', '核查事项', 'textarea', b ? '批次 ' + b.id + ' 的计量记录需核对。' : ''),
    ],
    (v) =>
      c.act('save', 'alerts', '', {
        ...v,
        batch: b?.id || '',
        origin: c.page,
        zone: c.data.companies.find((i) => i.name === v.company)?.zone,
      }),
  )
}

export function registerAlertButton(c) {
  return c.can('核查员') ? btn(icon('Plus') + '登记预警', () => raise(c), 'primary') : ''
}

export function reviewActions(r, c) {
  const eligible = r.type === '账实偏差' && r.evidencePack?.referralEligible && !r.referralPending
  const perform = (action, title, fields) =>
    c.form(title + ' · ' + r.id, fields, (v) => c.act(action, 'alerts', r.id, v), title)
  function process(action, title) {
    const fields = [
      reviewer(c, '复核人'),
      field('basis', '复核依据', 'textarea', '', {
        hint: 'AI提示，仅供复核。请填写所核对的记录编号、计量凭证或调查材料。',
      }),
      field('conclusion', '复核结论', 'textarea', '', {
        hint: action === 'return' ? '请写明退回原因及补证要求。' : '请写明核查结果和处理意见。',
      }),
    ]
    if (action === 'refer') {
      fields.push(
        field('assessment', '人工核实结果', 'select', '', { options: ['无合理解释'] }),
        field('explanationReview', '说明核实情况及未采纳原因', 'textarea', '', {
          hint: '只登记模拟移送，不向外发送。工单须补充移送反馈后再次复核。',
        }),
      )
    } else if (action === 'close' && (eligible || r.referralPending)) {
      fields.push(field('explanationReview', r.referralPending ? '移送反馈' : '偏离解释及采纳依据', 'textarea'))
    }
    perform(action, title, fields)
  }

  const enterprise = c.role === '演示管理员' || (c.role === '企业经办人' && r.company === c.actorCompany)
  const statement = (action, title) => btn(title, () => perform(action, title, [note(title + '内容及依据')]))
  const canAppeal = r.status === '已办结' || r.referralPending
  const followUp = enterprise
    ? (canAppeal ? statement('appeal', '申诉') : '') +
      (r.status !== '已办结' ? statement('explain', '补充说明') : '')
    : ''
  if (r.status === '已办结') {
    const reopen = () => perform('reopen', '重新核查', [note('新证据及重开依据')])
    return followUp + (c.can('复核员') ? btn('重新核查', reopen) : '')
  }
  if (r.status === '复核中') {
    if (!c.can('复核员')) return followUp || '请由复核员办理'
    return (
      followUp +
      btn('退回补证', () => process('return', '退回补证')) +
      (eligible ? btn('登记移送（模拟）', () => process('refer', '登记移送（模拟）')) : '') +
      btn('复核归档', () => process('close', '复核归档'), 'primary')
    )
  }
  if (!c.can('核查员')) return followUp || '请由核查员办理'
  const inspect = () =>
    perform('inspect', '提交核查', [
      field('owner', '核查人', 'select', c.actorName, {
        options: [...new Set([c.actorName, ...inspectorNames(c.data)])],
        hint: r.owner ? '上次核查人 · ' + r.owner : '',
      }),
      note(r.referralPending ? '移送反馈及核查依据' : '现场核查记录及依据'),
    ])
  return followUp + btn('提交核查记录', inspect, 'primary')
}
