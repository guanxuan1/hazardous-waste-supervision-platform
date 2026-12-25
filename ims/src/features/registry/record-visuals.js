import { esc, fmt, icon, sum } from '../../components/operations/ui.js'
import { facts, feature } from '../shared/record-cards.js'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import { badge, containerArt, instrument, tanker } from './archive-art.js'
import { related } from './company-links.js'

const percent = n => Math.max(0, Math.min(100, Number(n) || 0))

function expiryLabel(date, today) {
  const remaining = (Date.parse(date) - Date.parse(today)) / 86400000
  if (!Number.isFinite(remaining)) return '未登记到期日'
  if (!remaining) return '今日到期'
  return remaining < 0 ? '已过期 ' + -remaining + ' 天' : '距到期 ' + remaining + ' 天'
}

export function companyLink(row, key, label, showLabel = false) {
  const count = row[key]
  return `<a href="#${key}/${esc(row.id)}" title="查看${label}" aria-label="${esc(row.name)}的${label}（${count}）">${showLabel ? label : ''}<b>${count}</b></a>`
}

export function companyPanel(r) {
  const received = r.receipts
  const peak = Math.max(...received.map(b => +b.received), 0)
  const chart = received.length ? `<div class="receipt-chart">
    <div>${received.map(b => {
      const label = esc(b.id + ' · 签收 ' + fmt(b.received) + ' 吨')
      return `<i style="--quantity:${peak ? percent(b.received / peak * 100) : 0}%" title="${label}" role="img" aria-label="${label}"></i>`
    }).join('')}</div>
    <small>签收量 · ${received.length} 批</small>
  </div>` : '<small>暂无签收记录</small>'
  const links = related.map(([key, label]) => companyLink(r, key, label, true))
  return feature('Package', '累计签收', fmt(r.received) + ' 吨', '关联批次 ' + r.batches + ' 批', chart) +
    `<div class="company-links">${links.join('')}</div>` +
    facts([['行业', r.industry], ['所在镇街', r.town || r.zone], ['许可到期', r.permitExpiry || '待补录']])
}

export function storagePanel(r, rules) {
  const { rule, limit } = liquidLevelRule(rules)
  const alert = r.level >= limit
  return `<div class="capacity-panel" data-alert="${alert}">
    <div>剩余容积 <strong>${fmt(r.capacity * (100 - r.level) / 100)} m³</strong>
      <b>${alert ? '液位预警' : '当前液位'} ${esc(r.level)}%</b></div>
    <div class="capacity-scale" aria-hidden="true">
      <span style="width:${percent(r.level)}%"></span>
      ${rule ? '<i style="left:' + percent(limit) + '%"></i>' : ''}
    </div>
    <div>0% <span>${rule ? '预警阈值 ' + esc(limit) + '%' : '预警规则未启用'}</span> 100%</div>
  </div>` + facts([['总容积', fmt(r.capacity) + ' m³'], ['今日用水', fmt(r.water) + ' m³'], ['废物代码', r.code]])
}

export function vehiclePanel(r) {
  const codes = String(r.codes || '').split(/[,，、;；\s]+/).filter(Boolean)
  return feature('Truck', '车辆核载', fmt(r.capacity) + ' 吨', '容积 ' + (r.volume ? fmt(r.volume) + ' m³' : '未登记'), tanker()) +
    `<div class="vehicle-codes">可收运${codes.map(code => '<span>' + esc(code) + '</span>').join('') || ' · 未登记'}</div>` +
    facts([['可用时段', r.availableFrom && r.availableTo ? r.availableFrom + ' – ' + r.availableTo : '未登记'],
      ['资质到期', r.expiry || '未登记']])
}

export function peoplePanel(r) {
  return feature('UserRound', '岗位', r.role, r.company, badge()) +
    facts([['联系电话', r.phone], ['资质到期', r.expiry || '未登记']])
}

export function instrumentPanel(r) {
  const reading = r.reading == null || r.reading === '' ? '暂无读数' : r.reading + ' ' + (r.unit || '')
  return feature('Gauge', r.type + ' · 模拟读数', reading, '上次校准 ' + (r.calibration || '未登记'),
    instrument(r.reading, r.unit)) + facts([['安装位置', r.site], ['维护记录', r.note || '暂无记录']])
}

export function wastePanel(r, data) {
  const points = data.sites.filter(s => s.code === r.code)
  const batches = data.batches.filter(b => b.code === r.code)
  return feature('Recycle', '品类代码', r.code, '包装方式 · ' + r.package, containerArt(r.package)) +
    facts([['关联点位', points.length + ' 个'], ['产废批次', batches.length + ' 批'], ['累计签收', fmt(sum(batches, 'received')) + ' 吨']])
}

export function contractPanel(r, today) {
  const start = Date.parse(r.effectiveDate || r.date)
  const span = Date.parse(r.expiry) - start
  const progress = span > 0 ? percent((Date.parse(today) - start) / span * 100) : null
  const terminated = r.status === '已终止'
  return `<div class="term-panel">
    <div>${icon('CalendarDays', 16)} 有效期至 <b>${terminated ? '合同已终止' : expiryLabel(r.expiry, today)}</b></div>
    <strong>${esc(r.expiry || '未登记')}</strong>
    ${progress == null || terminated ? '' : '<div class="term-line" aria-hidden="true"><i style="width:' + progress + '%"></i></div>'}
    <small>${r.effectiveDate ? '生效 ' + esc(r.effectiveDate) : '登记 ' + esc(r.date || '未登记')} <span>业务日期 ${esc(today)}</span></small>
  </div>` + facts([['产废企业', r.company], ['处置单位', r.destination]])
}

export function qualification(r, today) {
  return `<span class="qualification" data-expired="${Boolean(r.expiry && r.expiry < today)}">
    ${icon('CalendarDays', 15)} ${expiryLabel(r.expiry, today)}</span>`
}
