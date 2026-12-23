import { btn, form, kpis, link, table, tag } from '../../../components/operations/ui.js'
import { card, deck, feature, facts } from '../../shared/record-cards.js'
import { workArea, info } from '../../logistics/components/shared.js'
import { declare } from '../../traceability/batch-actions.js'
import { riskSignals } from '../risk-signals.js'

export default function SignalsPage(c) {
  const rows = riskSignals(c)
  const count = (type) => rows.filter((r) => r.type === type).length
  function investigate(r) {
    form(
      '转入核查 · ' + r.id,
      [
        {
          key: 'level',
          label: '研判风险',
          type: 'select',
          options: ['高风险', '中风险', '低风险'],
          required: true,
        },
        { key: 'reason', label: '核查事项', value: r.reason, type: 'textarea', required: true },
      ],
      (v) =>
        c.act('save', 'alerts', '', {
          ...v,
          reason: r.id + ' · ' + v.reason,
          batch: r.batch,
          company: r.company,
          type: r.type,
        }),
      '登记预警',
    )
  }
  const actions = (r) =>
    link('查看来源', r.href, 'compact') +
    (r.type === '暂存液位超限' && c.can('企业经办人')
      ? btn('发起申报', () => declare(c, null, r.id), 'compact')
      : '') +
    (r.active
      ? btn('查看工单', () => c.alert(r.active), 'primary compact')
      : r.company && c.can('核查员')
        ? btn('转核查', () => investigate(r), 'primary compact')
        : '')
  return workArea(
    kpis(
      [
        ['全部线索', rows.length, '条', 'ScanLine'],
        ['液位超限', count('暂存液位超限'), '处', 'Gauge'],
        ['资质到期或临期', count('运输资质'), '辆', 'Truck'],
        ['关联工单', rows.filter((r) => r.active).length, '条', 'ShieldAlert'],
      ],
      [
        {},
        { filter: { type: '暂存液位超限' } },
        { filter: { type: '运输资质' } },
        { match: (r) => Boolean(r.active) },
      ],
    ),
    info(
      '规则筛查使用演示业务日。运输资质提前 30 天提示，预约按跨日未到达检查。申报量与实收量不同仅提示复核，检测对照值取自填报。未接入真实定位或电子围栏。',
    ),
    table({
      title: '规则线索',
      rows,
      actions: link('风险工单', 'supervision'),
      filters: [
        ['type', '线索类型'],
        ['status', '全部状态'],
        ['zone', '全部辖区'],
      ],
      visual: deck(c, '线索卡', 'ScanLine', (r) =>
        card(c, r, {
          title: r.title,
          sub: r.zone,
          tone: r.active ? 'blue' : 'amber',
          body:
            feature('ShieldAlert', '规则提示', r.type, r.reason) +
            facts([
              ['关联工单', r.active?.id || '—'],
              ['处理进度', r.active?.status || '请核实来源'],
            ]),
          actions: actions(r),
        }),
      ),
      columns: [
        ['编号', 'id'],
        ['对象', 'title'],
        ['辖区', 'zone'],
        ['类型', 'type'],
        ['触发依据', 'reason'],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
