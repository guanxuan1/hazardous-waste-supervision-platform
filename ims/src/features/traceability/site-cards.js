import { fmt, esc, icon } from '../../components/operations/ui.js'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import { card, deck, dial, facts, feature } from '../shared/record-cards.js'

export function siteCards(c, actions) {
  const monitor = c.page === 'monitor'
  const { rule, limit } = liquidLevelRule(c.data.rules)
  return deck(c, monitor ? '监测卡' : '画像卡', monitor ? 'Activity' : 'ChartSpline', (r, all) => {
    const peak = all.reduce((max, row) => Math.max(row.got, max), 0)
    const over = r.level >= limit
    const gauge = monitor
      ? feature(
          'Droplets',
          '模拟监测 · ' + r.storage,
          r.level + '%',
          rule ? '液位阈值 ' + limit + '%' : '液位预警未启用',
          dial(r.level),
        )
      : feature('ChartNoAxesCombined', '累计签收', fmt(r.got) + ' 吨', '累计 ' + r.num + ' 批') +
        `<div class="record-meter" aria-hidden="true"><i style="width:${peak ? Math.max(0, (r.got / peak) * 100) : 0}%"></i></div>`
    return card(c, r, {
      title: r.name,
      sub: r.company + ' · ' + r.zone,
      status: monitor ? (!rule ? '未启用' : over ? '液位超限' : '正常') : r.status,
      tone: monitor ? (over ? 'amber' : 'teal') : 'blue',
      body:
        gauge +
        facts([
          ['今日用水', fmt(r.water) + ' m³'],
          ['今日申报', fmt(r.real) + ' 吨'],
        ]),
      foot: icon('Package', 15) + esc(r.code),
      actions: actions(r),
    })
  })
}
