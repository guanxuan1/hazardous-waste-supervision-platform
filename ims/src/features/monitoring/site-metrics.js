import { fmt, kpis, sum } from '../../components/operations/ui.js'

export function siteRows(c) {
  const d = c.data
  return d.sites.map((s) => {
    const list = d.batches.filter((b) => b.company === s.company && b.site === s.name)
    const material = d.reagents.filter(
      (r) => r.company === s.company && r.site === s.name && r.status === '正常',
    )
    const real = sum(
      list.filter((b) => b.date === c.today && b.status !== '已退回'),
      'amount',
    )
    return {
      ...s,
      real,
      num: list.length,
      got: sum(list, 'received'),
      count: material.length,
      theory: material.reduce((a, r) => a + (r.usage * r.factor) / 1000, 0),
    }
  })
}

export function liquidLevelRule(rules) {
  const rule = rules.find((r) => r.name === '液位预警阈值' && r.status === '启用')
  return { rule, limit: rule ? +rule.value : Infinity }
}

export function monitoringSummary(rows, { rule, limit }) {
  const over = rows.filter((r) => r.level >= limit)
  return kpis(
    [
      ['产废点', rows.length, '个', 'MapPin'],
      ['今日用水', fmt(sum(rows, 'water')), 'm³', 'Droplets'],
      ['达到提醒值', over.length, '个', 'TriangleAlert'],
      ['液位阈值', rule?.value ?? '未启用', rule ? '%' : '', 'Gauge'],
    ],
    [
      'sites',
      { match: (r) => r.water > 0 },
      { match: (r) => r.level >= limit },
      rule ? 'rules/' + rule.id : 'rules',
    ],
  )
}
