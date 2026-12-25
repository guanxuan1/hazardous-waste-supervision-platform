import { btn, esc, icon, kv, modal } from '../../components/operations/ui.js'
import { classification, matrix, profiles } from './archive-profile.js'
import { categories, categoryCode, categoryLabel, isHistorical } from './water-categories.js'
import './profile-view.css'

const states = ['已齐备', '待补录', '待核查']
export const profileFilter = ['archiveCheck', '资料核对', {
  values: states, match: (r, value) => r.coverage === value || r.review === value,
}]

function ruleSheet(waste) {
  if (!waste) return '<p class="hint">未找到对应的品类代码，请核对品类档案。</p>'
  return '<h3>适用规则矩阵</h3>' + kv([
    ...(categoryCode(waste.category) ? [['平台分类代码', categoryCode(waste.category)]] : []),
    ['监管属性', classification(waste)], ['属性判定依据', waste.classBasis],
    ...matrix.map(f => [f.label, waste[f.key] || '待配置']),
    ['规则版本', waste.ruleVersion], ['规则依据', waste.ruleBasis],
  ])
}

function ruleCells(row) {
  const labels = ['申报', '运输', '联单', '资质', '留存', '分级']
  return '<span class="profile-cells">' + matrix.map(({ key, label }, i) =>
    `<span data-filled="${Boolean(row[key])}" title="${esc(label + ' · ' + (row[key] || '待配置'))}">${labels[i]}</span>`
  ).join('') + '</span>'
}

function matrixView(rows, open) {
  const groups = rows.some(isHistorical) ? [...new Set(rows.map(r => r.category))] : categories
  const html = groups.map(group => {
    const records = rows.filter(r => r.category === group)
    return `<section class="profile-group"><h3>${esc(categoryLabel(group) || '未分类')}<small>${records.length} 项</small></h3>
      ${records.map(r => btn('<span>' + esc(r.code + ' · ' + r.name) + ruleCells(r) + '</span><b>' +
          matrix.filter(f => r[f.key]).length + '/6</b>' + icon('ArrowRight', 15),
          () => open(r), 'ghost')).join('') || '<small>暂无匹配品类</small>'}</section>`
  }).join('')
  modal('废水分类矩阵', '<p class="hint">按当前查询范围分组。青色表示已登记，灰色表示待配置。点选品类查看依据，待定性记录需先核查。</p>' + html)
}

export function profileBand(page) {
  return `<div class="profile-band">
    <div class="profile-rate">${icon('FileCheck2', 18)} 档案完整率 <strong>—</strong><i></i><small title="当前范围内已填写的可见核对项占比"></small></div>
    <div class="profile-states">${states.map(state =>
      `<button type="button" data-state="${state}">${state} <b>0</b></button>`).join('')}</div>
    <button type="button" class="profile-open">${page === 'wastes' ? '分类矩阵' : '核对清单'} ${icon('ArrowUpRight', 16)}</button>
  </div>`
}

export function bindProfile(page, open) {
  return (node, apply) => {
    const bar = node.closest('.lg-work').querySelector('.profile-band')
    const buttons = bar.querySelectorAll('[data-state]')
    const launch = bar.querySelector('.profile-open')
    for (const button of buttons) button.onclick = () => apply({
      archiveCheck: button.getAttribute('aria-pressed') === 'true' ? '' : button.dataset.state,
    })
    return (filter, filtered) => {
      const rows = filtered('archiveCheck')
      const rate = rows.length ? rows.filter(r => !r.missing.length).length / rows.length * 100 : 0
      bar.querySelector('strong').textContent = rows.length ? Number(rate.toFixed(1)) + '%' : '—'
      const total = rows.reduce((sum, r) => sum + r.checkCount, 0)
      const filled = total - rows.reduce((sum, r) => sum + r.missing.length, 0)
      const progress = total ? 100 * filled / total : 0
      bar.querySelector('.profile-rate small').textContent = total ? '核对项已填 ' + Number(progress.toFixed(1)) + '%' : ''
      bar.style.setProperty('--filled', progress + '%')
      for (const button of buttons) {
        const value = button.dataset.state
        button.setAttribute('aria-pressed', String(filter.archiveCheck === value))
        button.querySelector('b').textContent = rows.filter(r => profileFilter[2].match(r, value)).length
      }
      launch.onclick = () => {
        if (page === 'wastes') return matrixView(filtered(), open)
        const list = filtered()
        modal('档案核对清单 · ' + list.length + ' 条',
          '<p class="hint">完整率按基础核对项全部填写的档案占比计算。待核查可与齐备、待补录重叠，结果仅反映当前可见资料。</p>' +
          '<div class="profile-list">' + (list.map(r =>
            btn('<span>' + esc((page === 'labs' ? r.site : page === 'storage' ? r.storage : r.name) + ' · ' + r.id) +
              '<small>' + esc([...r.warnings, ...r.missing].join(' · ') || '基础核对项已齐备') + '</small></span>' +
              icon('ArrowRight'), () => open(r), 'ghost')).join('') || '当前范围没有记录') + '</div>')
      }
    }
  }
}

export function profileLine(r) {
  return `<div class="profile-line" data-review="${r.warnings.length > 0}">
    <span>${icon(r.warnings.length ? 'TriangleAlert' : 'FileCheck2', 14)}${esc(r.focus)}</span>
    <b>资料 ${r.checkCount - r.missing.length} / ${r.checkCount}</b></div>`
}

export function reviewSummary(r) {
  return `<div class="profile-summary">${profileLine(r)}
    ${r.missing.length ? '<p>待补录　' + esc(r.missing.join('、')) + '</p>' : '<p>基础核对项已齐备</p>'}
    ${r.warnings.length ? '<p>待核查　' + esc(r.warnings.join('、')) + '</p>' : ''}
    </div>`
}

export function profileDetails(context, r, key) {
  if (key === 'wastes') return ruleSheet(r)
  const groups = profiles[key].map(([name, fields]) =>
    '<h3>' + name + '</h3>' + kv(fields.map(f => [f.label, r[f.key]]))).join('')
  if (key !== 'sites') return groups
  const devices = context.data.devices.filter(d => d.company === r.company && d.site === r.name)
  return groups + '<h3>关联设备</h3>' + (devices.length
    ? kv(devices.map(d => [d.name, d.id + ' · ' + d.status])) : '<small>未见关联设备</small>') +
    ruleSheet(context.data.wastes.find(w => w.code === r.code))
}
