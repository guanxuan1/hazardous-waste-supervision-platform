import { esc, fmt, icon, link } from '../../components/operations/ui.js'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import { card, facts, feature } from '../shared/record-cards.js'
import { profileLine } from './profile-view.js'
import { categoryLabel } from './water-categories.js'
import { archiveDeck as deck } from './archive-deck.js'
import {
  companyPanel, contractPanel, instrumentPanel, peoplePanel, qualification, storagePanel, vehiclePanel, wastePanel,
} from './record-visuals.js'

function siteLevel(row, rules) {
  const { rule, limit } = liquidLevelRule(rules)
  const level = Math.min(100, Math.max(0, Number(row.level) || 0))
  const alarm = row.level >= limit
  const marker = rule && Number.isFinite(limit)
    ? '<i class="site-limit" style="bottom:' + Math.min(100, Math.max(0, limit)) + '%"></i>'
    : ''
  return `<div class="site-level" data-alert="${alarm}">
    <div class="site-reading">
      <span>${icon('Droplets', 16)} ${esc(row.storage)} · 当前液位</span>
      <div><strong>${esc(row.level)}<small>%</small></strong>
        ${alarm ? '<b>' + icon('TriangleAlert', 14) + '液位预警</b>' : ''}
      </div>
      <span>${rule ? '预警阈值 ' + esc(limit) + '%' : '预警规则未启用'}</span>
      <span>废物代码 ${esc(row.code)}</span>
    </div>
    <div class="site-tank" aria-hidden="true">
      ${level ? '<div class="site-liquid" style="height:' + level + '%"></div>' : ''}
      <i class="site-scale"></i>${marker}
    </div>
  </div>` + facts([
    ['剩余容积', fmt(row.capacity * (100 - row.level) / 100) + ' m³'],
    ['总容积', fmt(row.capacity) + ' m³'],
    ['今日用水', fmt(row.water) + ' m³'],
  ])
}

function contents(c, r) {
  const d = c.data
  switch (c.page) {
    case 'companies':
      return companyPanel(r)
    case 'sites':
      return siteLevel(r, d.rules)
    case 'storage':
      return storagePanel(r, d.rules)
    case 'devices':
      return instrumentPanel(r)
    case 'vehicles':
      return vehiclePanel(r)
    case 'people':
      return peoplePanel(r)
    case 'contracts':
      return contractPanel(r, c.today)
    case 'wastes':
      return wastePanel(r, d)
    case 'reagents':
      return (
        feature('Droplets', '试剂消耗量', fmt(r.usage) + ' kg', r.site) +
        facts([
          ['产废系数', r.factor],
          ['理论产废量', r.status === '正常' ? fmt((r.usage * r.factor) / 1000) + ' 吨' : '未计入'],
        ])
      )
  }
}

function tone(c, r) {
  if (['离线', '已到期', '已终止', '停用'].includes(r.status)) return 'amber'
  if (c.page === 'sites') return 'teal'
  if (c.page === 'reagents' || c.page === 'people') return 'violet'
  return ['devices', 'storage', 'wastes'].includes(c.page) || r.type === '处置单位' ? 'teal' : 'blue'
}

export function recordCards(c, actions) {
  const names = {
    reagents: '试剂卡',
    storage: '液位卡',
    devices: '设备卡',
    contracts: '合同卡',
    vehicles: '车辆卡',
    people: '人员卡',
  }
  return deck(c, names[c.page] || '档案卡', 'Layers', (r) => {
    const subtitle = {
      companies: r.type,
      sites: r.company,
      storage: r.name,
      vehicles: '驾驶员 · ' + (r.driver || '未登记'),
      people: r.zone,
      contracts: r.zone,
      devices: r.company,
      wastes: categoryLabel(r.category),
      reagents: r.company,
    }[c.page]
    let foot = icon('MapPin', 15) + esc(r.zone)
    if (['companies', 'sites', 'storage'].includes(c.page)) {
      foot = link('关联批次' + icon('ArrowUpRight', 14), 'traceability/' + r.id, 'compact ghost')
    } else if (['people', 'vehicles'].includes(c.page)) {
      foot = qualification(r, c.today)
    } else if (c.page === 'contracts') {
      foot = icon('FileCheck2', 15) + '合同与资质'
    }
    return card(c, r, {
      status: ['sites', 'storage'].includes(c.page) ? '档案' + r.status : r.status,
      title: c.page === 'storage' ? r.storage : r.name,
      sub: ['people', 'contracts', 'devices', 'wastes'].includes(c.page)
        ? subtitle
        : [r.zone, subtitle].filter(Boolean).join(' · '),
      tone: tone(c, r),
      body: contents(c, r) + (r.checkCount ? profileLine(r) : ''),
      foot,
      actions: actions(r),
    })
  })
}
