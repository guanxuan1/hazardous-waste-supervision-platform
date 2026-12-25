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
        zone: c.data.companies.find((i) => i.name === v.company)?.zone,
      }),
  )
}

export function registerAlertButton(c) {
  return c.can('核查员') ? btn(icon('Plus') + '登记预警', () => raise(c), 'primary') : ''
}

const reviewNotes = {
  reopen: '新证据及重开依据',
  inspect: '现场核查记录及依据',
  close: '复核结论与归档依据',
  return: '退回原因及补证要求',
}

export function reviewActions(r, c) {
  function process(action, title) {
    const actor =
      action === 'inspect'
        ? field('owner', '核查人', 'select', c.actorName, {
            options: [...new Set([c.actorName, ...inspectorNames(c.data)])],
            hint: r.owner ? '上次核查人 · ' + r.owner : '',
          })
        : reviewer(c, '复核人')
    const fields = [actor, note(reviewNotes[action])]
    c.form(title, fields, (v) => c.act(action, 'alerts', r.id, v), title)
  }

  if (r.status === '已办结') return c.can('复核员') ? btn('重新核查',()=>process('reopen','重新核查')) : ''
  if (r.status === '复核中') {
    if (!c.can('复核员')) return '请由复核员办理'
    return (
      btn('退回补证', () => process('return', '退回补证')) +
      btn('复核归档', () => process('close', '复核归档'), 'primary')
    )
  }
  return c.can('核查员')
    ? btn('提交核查记录', () => process('inspect', '提交核查'), 'primary')
    : '请由核查员办理'
}
