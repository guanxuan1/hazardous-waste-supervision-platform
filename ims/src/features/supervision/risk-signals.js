import { stationRows } from './water-measurements.js'

export function riskSignals(c) {
  const { dossiers, alerts } = c.data
  const rows = []
  const add = (r, type, reason) => {
    const linked = alerts.filter(a => a.source === r.id && a.type === type)
    const active = linked.find(a => a.status !== '已办结') || linked[0]
    rows.push({
      id: r.id, company: r.company, zone: r.zone, kind: r.kind, type, reason,
      status: active ? active.status === '已办结' ? '已办结' : '已有工单' : '待研判',
      active,
    })
  }
  for (const r of stationRows(dossiers)) {
    if (r.difference != null && r.difference !== 0 && !r.reason)
      add({ ...r, kind: 'pickup' }, '现场偏差待说明', '本站实测 ' + r.actual + ' 吨，申请 ' + r.amount + ' 吨，缺少偏差说明')
  }
  for (const r of dossiers) {
    if (r.kind === 'pickup' && (r.overdue || r.transferOverdue))
      add(r, '收运超时', r.transferOverdue ? '已超过转运期限 ' + r.transferDueDay : '已超过回复期限 ' + r.dueDay)
    if (r.kind !== 'annual' || !['审核中', '通过审核'].includes(r.status)) continue
    const lines = r.planLines?.length ? r.planLines : [r]
    const over = lines.filter(line => line.limit != null && line.amount > line.limit ||
      line.contractAmount != null && line.amount > line.contractAmount)
    if (over.length) add(r, '计划超量', over.map(line => line.waterType + ' ' + line.amount + ' 吨').join('、') + ' 超过批复量或签订量')
    if (r.status !== '通过审核') continue
    const used = new Map()
    for (const p of dossiers) {
      if (p.kind === 'pickup' && p.parent === r.id && p.collected != null)
        used.set(p.waterType, (used.get(p.waterType) || 0) + Math.round(p.collected * 1000))
    }
    const excess = lines.filter(line => line.amount != null && used.get(line.waterType) > Math.round(line.amount * 1000))
    if (excess.length) add(r, '收运超过计划', excess.map(line =>
      line.waterType + ' 已收运 ' + used.get(line.waterType) / 1000 + ' 吨，计划 ' + line.amount + ' 吨').join('、'))
  }
  return rows
}
