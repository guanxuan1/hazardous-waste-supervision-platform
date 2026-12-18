import { esc, fmt, icon, link, sum } from '../../components/operations/ui.js'
import { liquidLevelRule } from '../monitoring/site-metrics.js'
import { card, deck, dial, facts, feature } from '../shared/record-cards.js'

function contents(c, r) {
  const d = c.data
  switch (c.page) {
    case 'companies': {
      const batches = d.batches.filter((b) => b.company === r.name || b.destination === r.name)
      return (
        feature(
          'Package',
          '关联批次',
          batches.length + ' 批',
          '累计签收 ' + fmt(sum(batches, 'received')) + ' 吨',
        ) +
        facts([
          ['联系人', r.contact],
          ['联系电话', r.phone],
        ])
      )
    }
    case 'storage':
    case 'sites':
      return (
        feature(
          'Droplets',
          r.storage + (r.level >= liquidLevelRule(d.rules).limit ? ' · 液位超限' : ' · 当前液位'),
          r.level + '%',
          '剩余容积 ' + fmt((r.capacity * (100 - r.level)) / 100) + ' m³',
          dial(r.level),
        ) +
        facts([
          ['总容积', fmt(r.capacity) + ' m³'],
          ['今日用水', fmt(r.water) + ' m³'],
        ])
      )
    case 'devices':
      return (
        feature(
          'Gauge',
          r.type + ' · 模拟读数',
          r.reading == null || r.reading === '' ? '暂无读数' : r.reading + ' ' + (r.unit || ''),
          '上次校准 ' + (r.calibration || '未登记'),
          r.unit === '%' && r.reading !== '' && r.reading != null ? dial(r.reading) : '',
        ) +
        facts([
          ['安装位置', r.site],
          ['维护记录', r.note || '暂无记录'],
        ])
      )
    case 'vehicles':
      return (
        feature('Truck', '车辆核载', fmt(r.capacity) + ' 吨', '可收运代码 ' + r.codes) +
        facts([
          ['驾驶员', r.driver],
          ['登记容积', r.volume ? fmt(r.volume) + ' m³' : '未登记'],
          ['可用时段', r.availableFrom ? r.availableFrom + ' – ' + r.availableTo : '未登记'],
          ['资质到期', r.expiry],
        ])
      )
    case 'people':
      return (
        feature('UserRound', '岗位', r.role, r.company) +
        facts([
          ['联系电话', r.phone],
          ['资质到期', r.expiry],
        ])
      )
    case 'contracts':
      return (
        feature('CalendarDays', '有效期至', r.expiry, '登记日期 ' + r.date) +
        facts([
          ['产废企业', r.company],
          ['处置单位', r.destination],
        ])
      )
    case 'wastes':
      return (
        feature('Recycle', r.category, r.code, '包装方式 ' + r.package) +
        facts([
          ['关联点位', d.sites.filter((s) => s.code === r.code).length + ' 个'],
          ['产废批次', d.batches.filter((b) => b.code === r.code).length + ' 批'],
        ])
      )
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
  if (['sites', 'storage'].includes(c.page) && r.level >= liquidLevelRule(c.data.rules).limit) return 'amber'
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
      vehicles: '收运车辆',
      people: r.role,
      contracts: r.company,
      devices: r.company,
      wastes: r.category,
      reagents: r.company,
    }[c.page]
    const foot = ['companies', 'sites', 'storage'].includes(c.page)
      ? link('关联批次' + icon('ArrowUpRight', 14), 'trace/' + r.id, 'compact ghost')
      : icon('MapPin', 15) + esc(r.zone)
    return card(c, r, {
      status: ['sites', 'storage'].includes(c.page) ? '档案' + r.status : r.status,
      title: c.page === 'storage' ? r.storage : r.name,
      sub: [r.zone, subtitle].filter(Boolean).join(' · '),
      tone: tone(c, r),
      body: contents(c, r),
      foot,
      actions: actions(r),
    })
  })
}
