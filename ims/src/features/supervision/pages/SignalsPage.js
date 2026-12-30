import { btn, form, kpis, table, tag } from '../../../components/operations/ui.js'
import { openWaterHub } from '../../shared/water/hub'
import { jurisdictionRows } from '../../shared/jurisdiction'
import { riskSignals } from '../risk-signals.js'

export default function SignalsPage(c) {
  const rows = jurisdictionRows(c, riskSignals(c))
  function investigate(r) {
    form('转核查工单 · ' + r.id, [
      { key: 'level', label: '风险等级', type: 'select', options: ['高风险', '中风险', '低风险'], required: true },
      { key: 'reason', label: '核查事项', value: r.reason, type: 'textarea', required: true },
    ], values => c.act('save', 'alerts', '', {
      ...values, source: r.id, company: r.company, type: r.type,
    }), '生成核查工单')
  }
  const actions = r => btn('查看原单', () => openWaterHub(r.kind, r.id), 'ghost compact') +
    (r.active ? btn('查看工单', () => c.alert(r.active), 'compact') :
      c.can('核查员') ? btn('转核查', () => investigate(r), 'primary compact') : '')
  const states = ['待研判', '已有工单', '已办结']
  const head = kpis([
    ['全部线索', rows.length, '条', 'ScanLine'],
    ...states.map((status, i) => [status, rows.filter(r => r.status === status).length, '条',
      ['TriangleAlert', 'ClipboardList', 'CheckCheck'][i]]),
  ], [{}, ...states.map(status => ({ filter: { status } }))])
  return '<div class="stack lg-work">' + head + table({
    title: '风险线索', rows, search: '单号、企业或核查事项',
    filters: [['type', '线索类型'], ['status', '全部状态'], ['zone', '辖区']],
    columns: [
      ['来源单号', 'id'], ['企业', 'company'], ['线索类型', 'type'], ['核查事项', 'reason'],
      ['状态', r => tag(r.status)], ['操作', actions],
    ],
  }) + '</div>'
}
