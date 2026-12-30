import { esc } from '../../components/operations/ui.js'

export const statuses = ['待核查', '核查中', '待补证', '复核中', '已办结']
export const levels = ['高风险', '中风险', '低风险']

export function riskOrder(a, b) {
  return (
    Number(a.status === '已办结') - Number(b.status === '已办结') ||
    levels.indexOf(a.level) - levels.indexOf(b.level) ||
    (b.events?.at(-1)?.time || b.date || '').localeCompare(a.events?.at(-1)?.time || a.date || '')
  )
}

function progress(rows) {
  const segments = []
  let offset = 0
  const legend = statuses
    .map((status) => {
      const n = rows.filter((r) => r.status === status).length
      const pct = rows.length ? (100 * n) / rows.length : 0
      if (pct) {
        const gap = pct === 100 ? 0 : Math.min(0.8, pct / 3)
        segments.push(`<circle data-state="${status}" cx="60" cy="60" r="49" pathLength="100"
        stroke-dasharray="${pct - gap} 100" stroke-dashoffset="${-offset}" />`)
        offset += pct
      }
      return `<button type="button" data-state="${status}" data-pick-status="${status}" aria-pressed="false">
       <i></i>${status}<b>${n} 单</b><small>${rows.length ? Number(pct.toFixed(1)) + '%' : '—'}</small></button>`
    })
    .join('')
  return `<section class="sv-panel">
    <div class="sv-title"><h2>工单办理进度</h2><span>按状态筛选</span></div>
    <div class="sv-status">
      <div class="sv-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true" fill="none">
          <circle cx="60" cy="60" r="59" stroke="#47626a" stroke-dasharray="0.7 3" />
          <g stroke-width="12" transform="rotate(-90 60 60)">
            <circle cx="60" cy="60" r="49" stroke="#20363f" />${segments.join('')}
          </g>
        </svg>
        <div><b>${rows.length}</b><span>全部工单</span></div>
      </div>
      <div class="sv-legend">${legend}</div>
    </div>
  </section>`
}

function distribution(rows) {
  const zones = [...new Set(rows.map((r) => r.zone || ''))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const counts = levels.map((level) =>
    zones.map((zone) => rows.filter((r) => (r.zone || '') === zone && r.level === level).length),
  )
  const max = Math.max(1, ...counts.flat())
  const multipleZones = zones.length > 1
  const header = zones
    .map((zone) =>
      !multipleZones ? `<th scope="col">${esc(zone || '未登记')}</th>` : zone
        ? `<th scope="col"><button type="button" data-pick-zone="${esc(zone)}" aria-pressed="false">${esc(zone)}</button></th>`
        : '<th scope="col">未登记</th>',
    )
    .join('')
  const body = levels
    .map((level, i) => {
      const total = counts[i].reduce((sum, n) => sum + n, 0)
      const cells = counts[i]
        .map((n, j) => {
          const zone = zones[j]
          const shade = n ? 10 + (34 * n) / max : 0
          const value =
            zone && n
              ? `<button type="button" data-pick-zone="${multipleZones ? esc(zone) : ''}" data-pick-level="${level}" aria-pressed="false" aria-label="${esc(zone)}，${level} ${n} 单">${n}</button>`
              : `<span>${n}</span>`
          return `<td style="--tint:${shade}%">${value}</td>`
        })
        .join('')
      return `<tr data-risk="${level}"><th scope="row"><button type="button" data-pick-level="${level}" aria-pressed="false" ${total ? '' : 'disabled'}><i></i>${level}</button></th>${cells}${multipleZones ? '<td>' + total + '</td>' : ''}</tr>`
    })
    .join('')
  return `<section class="sv-panel">
    <div class="sv-title"><h2>辖区风险分布 <small>（单）</small></h2><span>点击数量筛选</span></div>
    ${
      rows.length
        ? `<div class="sv-matrix"><table aria-label="全部工单按风险等级和辖区统计">
        <thead><tr><th scope="col">风险等级</th>${header}${multipleZones ? '<th scope="col">合计</th>' : ''}</tr></thead><tbody>${body}</tbody>
      </table></div>`
        : '<div class="empty">暂无风险工单</div>'
    }
  </section>`
}

export function riskOverview(rows) {
  return `<div class="sv-insights">${progress(rows)}${distribution(rows)}</div>`
}

// The charts describe the visible snapshot. Each changes only its own dimensions in the work list.
export function bindRiskFilters(section, apply) {
  const charts = section.closest('.lg-work').querySelector('.sv-insights')
  const buttons = charts.querySelectorAll('button')
  for (const button of buttons) {
    button.onclick = () => {
      const { pickStatus, pickLevel, pickZone } = button.dataset
      const clear = button.getAttribute('aria-pressed') === 'true'
      apply(
        pickStatus
          ? { status: clear ? '' : pickStatus }
          : {
              level: clear ? '' : pickLevel || '',
              zone: clear ? '' : pickZone || '',
            },
      )
      if (section.getBoundingClientRect().top > window.innerHeight - 180)
        section.scrollIntoView({ block: 'start' })
    }
  }
  return ({ status, level, zone }) => {
    for (const button of buttons) {
      const { pickStatus, pickLevel, pickZone } = button.dataset
      const selected = pickStatus
        ? pickStatus === status
        : (pickLevel || '') === (level || '') && (pickZone || '') === (zone || '')
      button.setAttribute('aria-pressed', String(selected))
    }
  }
}
