import { fmt } from '../../components/operations/ui.js'

export function riskSignals(c) {
  const d = c.data,
    rows = []
  const add = (r, type, reason, href, company = r.company, batch = '') => {
    const active = d.alerts.find(
      (a) =>
        a.status !== '已办结' &&
        a.type === type &&
        (a.source === r.id ||
          (batch && a.batch === batch) ||
          (a.company === company && a.reason.startsWith(r.id + ' · '))),
    )
    rows.push({
      id: r.id,
      title: company || r.plate,
      company,
      batch,
      zone: r.zone,
      status: active ? '已有工单' : '待研判',
      type,
      reason,
      href,
      active,
    })
  }
  const threshold = d.rules.find((r) => r.id === 'GZ-2612-001' && r.status === '启用')
  if (threshold)
    for (const r of d.sites) {
      if (+r.level >= +threshold.value)
        add(
          r,
          '暂存液位超限',
          r.name + ' · 液位 ' + r.level + '% 达到 ' + threshold.value + '%',
          'monitor/' + r.id,
        )
    }
  for (const r of d.vehicles) {
    const days = (Date.parse(r.expiry) - Date.parse(c.today)) / 86400000
    if (days <= 30)
      add(
        r,
        '运输资质',
        r.expiry + (days < 0 ? ' 已到期' : ' 到期 · 剩余 ' + days + ' 天'),
        'vehicles/' + r.id,
      )
  }
  for (const r of d.batches) {
    if (
      r.slot &&
      r.slot.slice(0, 10) < c.today &&
      ['待派车', '已派车'].includes(r.status) &&
      !['到达', '离开'].includes(r.driverNode)
    )
      add(r, '预约逾期', r.slot + ' · ' + r.status + '，未记录到达', 'dispatch/' + r.id, r.company, r.id)
    if (
      r.received != null &&
      r.manifestWeight != null &&
      Math.round(r.manifestWeight * 1000) !== Math.round(r.received * 1000)
    )
      add(
        r,
        '联单签收差异',
        '联单 ' + fmt(r.manifestWeight) + ' 吨 · 签收 ' + fmt(r.received) + ' 吨',
        'manifests/' + r.id,
        r.company,
        r.id,
      )
    if (r.received != null && Math.round(r.amount * 1000) !== Math.round(r.received * 1000))
      add(
        r,
        '申报签收差异',
        '申报 ' + fmt(r.amount) + ' 吨 · 签收 ' + fmt(r.received) + ' 吨',
        'traceability/' + r.id,
        r.company,
        r.id,
      )
  }
  for (const r of d.dossiers) {
    if (r.kind === 'annual' && r.amount > r.limit && r.status !== '退回修改')
      add(
        r,
        '计划超过批复',
        '计划 ' + fmt(r.amount) + ' 吨 · 填报批复量 ' + fmt(r.limit) + ' 吨',
        'water/' + r.id,
      )
    if (r.kind === 'annual' && r.status === '通过审核') {
      const done = d.dossiers
        .filter((p) => p.kind === 'pickup' && p.parent === r.id && p.collected != null)
        .reduce((n, p) => n + Math.round(p.collected * 1000), 0)
      if (done > Math.round(r.amount * 1000))
        add(
          r,
          '收运超过计划',
          '收运 ' + fmt(done / 1000) + ' 吨 · 计划 ' + fmt(r.amount) + ' 吨',
          'water/' + r.id,
        )
    }
    if (r.kind === 'quality' && r.reading > r.limit)
      add(
        r,
        '检测值待核对',
        r.indicator + ' ' + r.reading + ' ' + r.unit + ' · 填报对照值 ' + r.limit + ' ' + r.unit,
        'outfall/' + r.id,
      )
  }
  return rows
}
