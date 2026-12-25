import { esc, icon, btn, link, tag, fmt } from '../../components/operations/ui.js'
import { editSite } from '../registry/records.js'
let focus
function chart(series, key, label, unit, limit) {
  const upper =
    key === 'level' ? 100 : Math.max(1, Math.ceil((Math.max(...series.map((i) => +i[key])) * 1.15) / 4) * 4)
  const y = (v) => 190 - 160 * Math.min(1, v / upper)
  const x = (i) => (series.length === 1 ? 265 : 38 + (i * 434) / (series.length - 1))
  const coordinates = series.map((item, i) => [x(i), y(+item[key])])
  const path = 'M' + coordinates.map((p) => p.join(' ')).join(' L')
  const threshold = Number.isFinite(limit)
    ? `<line x1="38" y1="${y(limit)}" x2="472" y2="${y(limit)}" stroke="var(--at-warn)" stroke-width="1.6" stroke-dasharray="5 4"/>`
    : ''
  return `<div class="readingPlot"><div class="bar"><h3>${label}</h3><small>${threshold ? '预警值 ' + limit + '%' : unit}</small></div>
 <svg viewBox="0 0 510 230" role="img" aria-label="${label}，最近 ${series.length} 次读数" data-reading="${key}">
 ${[0, 1, 2, 3, 4].map((i) => `<text x="28" y="${y((i * upper) / 4) + 4}" text-anchor="end">${(i * upper) / 4}</text><line x1="38" y1="${y((i * upper) / 4)}" x2="472" y2="${y((i * upper) / 4)}" stroke="var(--at-line)"/>`).join('')}
 <path d="${path} L${x(series.length - 1)} 190 L${x(0)} 190 Z" fill="var(--curve)" opacity=".07"/>
 ${threshold}<path d="${path}" stroke="var(--curve)" stroke-linejoin="round" fill="none" stroke-width="2.6"/>
 ${series.map((s, i) => `<g><text x="${x(i)}" y="214" text-anchor="middle">${esc(s.time.slice(11, 16))}</text><circle cx="${x(i)}" cy="${y(s[key])}" r="4.5" stroke="var(--at-panel)" stroke-width="2" fill="${s[key] >= limit ? 'var(--at-warn)' : 'var(--curve)'}"><title>${esc(s.time)}　${fmt(s[key], 0)} ${unit}</title></circle></g>`).join('')}
 </svg></div>`
}
export function readings(rows, c, limit) {
  const r = rows.find((r) => r.id === focus) || rows[0]
  if (!r) return ''
  const series = r.samples?.length
    ? r.samples.slice(-6)
    : [{ time: c.today + ' 00:00', water: r.water, level: r.level }]
  queueMicrotask(() => {
    const el = document.querySelector('.fleet-shell[data-page="monitor"] #monitorSite')
    if (el)
      el.onchange = () => {
        focus = el.value
        c.refresh()
      }
  })
  return `<section class="panel stack"><div class="bar"><h2>点位监测</h2><div class="flex"><select id="monitorSite" aria-label="选择监测点位">${rows.map((s) => `<option value="${esc(s.id)}" ${s.id === r.id ? 'selected' : ''}>${esc(s.company)}　${esc(s.name)}</option>`).join('')}</select>${c.can('企业经办人', '审批员') ? btn(icon('PencilLine') + '更新读数', () => editSite(r, c), 'primary') : ''}</div></div>
 <div class="bar"><span>${esc(r.storage)}　${tag(!Number.isFinite(limit) ? '未启用' : r.level >= limit ? '液位超限' : '正常')}　当前液位 ${fmt(r.level, 0)}%</span><small>最近采样　${esc(series.at(-1).time)}</small></div>
 <div class="tiles">${chart(series, 'level', '液位变化（%）', '%', limit)}${chart(series, 'water', '当日累计用水（m³）', 'm³', Infinity)}</div>
 <div class="bar"><small>最近 ${series.length} 个采样点，悬停圆点查看读数。</small>${link('查看相关批次' + icon('ArrowRight'), 'traceability/' + r.id)}</div></section>`
}
