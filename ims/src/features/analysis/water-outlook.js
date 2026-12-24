import { esc, fmt, link } from '../../components/operations/ui.js'
import './water-outlook.css'

const tonnes = (n) => n == null ? '待核对' : fmt(n, 3) + ' 吨'
const total = (rows, key) => rows.reduce((n, r) => n + Math.round(r[key] * 1000), 0) / 1000
const ticket = (id) => link(esc(id), 'water/' + encodeURIComponent(id), 'compact')

function company(row) {
  const support = row.days ? row.days + ' 天 · ' + row.support : row.support
  return `<details class="wo-unit">
    <summary><strong>${esc(row.company)}</strong><span>${esc(support)}</span>
      <span>${tonnes(row.generatedWeekT)}</span><span>${tonnes(row.pickupWeekT)}</span><span>${tonnes(row.bookedT)}</span></summary>
    <div class="stack">
      ${row.periods.map((p) => `<div class="bar">
        <span>${esc(p.period)} · ${p.used ? '采用' : '未采用'} · 月产生 ${tonnes(p.generatedT)} · 月收运 ${tonnes(p.collectedT)} · 库存差额 ${tonnes(p.gapT)}</span>
        <div class="flex">${ticket(p.report)}${p.tickets.map(ticket).join('')}</div>
      </div>`).join('')}
      ${row.stopReason ? '<small>回看截至此处 · ' + esc(row.stopReason) + '</small>' : ''}
      ${row.bookings.length ? '<div class="bar">待转移联单<div class="flex">' + row.bookings.map(ticket).join('') + '</div></div>' : ''}
    </div>
  </details>`
}

export function waterOutlook(c) {
  const data = c.waterOutlook
  if (!data?.rows.length) return ''
  const rows = [...data.rows].sort((a,b) => b.bookedT - a.bookedT || b.pickupWeekT - a.pickupWeekT)
  const used = rows.filter((r) => r.days > 0)
  const estimate = (k) => used.length ? tonnes(total(used,k)) : '待核对'
  return `<details class="panel wo-panel">
    <summary><strong>零散废水七日参考</strong> <span>${esc(data.start)} 至 ${esc(data.end)}</span>
      <b>预计产生 ${estimate('generatedWeekT')}</b><b>收运参考 ${estimate('pickupWeekT')}</b>
      <b>已约待转移 ${tonnes(total(rows,'bookedT'))}</b><span>${used.length}/${rows.length} 家可测算</span>
    </summary>
    <p>按企业最近连续、已对平的完整月报计算日均值，最多取三个月。分别用产生量和联单实际收运量折算七天。
    已约量按预约日单列，不能重复相加。只供排班参考，不生成派车或结算。点击企业可查依据。 · ${esc(data.model)}</p>
    <div class="wo-scroll">
      <div class="wo-head"><b>产水企业</b><b>依据</b><b>预计产生</b><b>收运参考</b><b>已约待转移</b></div>
      ${rows.map(company).join('')}
    </div>
  </details>`
}
