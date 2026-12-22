import { btn, esc, fmt, icon, link, sum, table } from '../../components/operations/ui.js'
import { card, ribbon, priority } from '../shared/record-cards.js'
import { archiveDeck as deck } from './archive-deck.js'
import { workArea } from '../logistics/components/shared.js'
import { showRecord } from './record-actions.js'
import { companies } from './resources/companies.js'

function overview(c) {
  const d = c.data
  return priority(d.companies, c.pageId).map((row) => {
    const matches = (r) => r.company === row.name || r.destination === row.name
    const batches = d.batches.filter(matches)
    const sites = d.sites.filter(matches)
    const devices = d.devices.filter(matches)
    const contracts = d.contracts.filter(matches)
    const people = d.people.filter(matches)
    return {
      ...row,
      sites: sites.length,
      devices: devices.length,
      contracts: contracts.length,
      people: people.length,
      batches: batches.length,
      received: sum(batches, 'received'),
    }
  })
}

export default function registryRecords(c) {
  const d = c.data
  const header = ribbon([
    ['companies', 'Building2', '企业档案', d.companies.length, '家'],
    ['sites', 'MapPin', '产废点', d.sites.length, '个'],
    [
      'devices?metric=在线',
      'Activity',
      '在线设备',
      d.devices.filter((r) => r.status === '在线').length,
      '台',
    ],
    [
      'contracts?metric=生效中',
      'FileCheck2',
      '生效合同',
      d.contracts.filter((r) => r.status === '生效中').length,
      '份',
    ],
  ])
  const actions = (r) =>
    btn('企业详情', () => showRecord(companies, r, c), 'compact') +
    link('关联批次', 'trace/' + r.id, 'primary compact')
  function render(r) {
    const metrics = [
      ['产废点', r.sites, 'sites'],
      ['设备', r.devices, 'devices'],
      ['人员', r.people, 'people'],
      ['合同', r.contracts, 'contracts'],
    ]
    return card(c, r, {
      title: r.name,
      sub: r.zone + ' · ' + r.type,
      tone: r.status === '停用' ? 'slate' : r.type === '处置单位' ? 'teal' : 'blue',
      body: `<div class="portfolio-map">
        <span aria-hidden="true">${icon('Building2', 24)}</span>
        ${metrics.map(([label, n, key]) => `<a href="#${key}/${esc(r.id)}" aria-label="${esc(r.name)}的${label}（${n}）" title="查看${label}档案">
          <b>${n}</b>${label}${icon('ArrowUpRight', 13)}</a>`).join('')}
        </div>
        <div class="portfolio-totals">关联 ${r.batches} 批 <span>累计签收 ${fmt(r.received)} 吨</span></div>`,
      actions: actions(r),
    })
  }
  return workArea(
    header,
    table({
      title: '一企一档',
      rows: overview(c),
      search: '搜索企业、编号或园区',
      filters: [
        ['type', '全部类型'],
        ['zone', '全部园区'],
      ],
      actions: link('改造档案', 'labs') + link('企业档案' + icon('ArrowUpRight', 15), 'companies', 'primary'),
      visual: deck(c, '档案卡', 'Building2', render),
      columns: [
        ['编号', 'id'],
        ['企业名称', 'name'],
        ['园区', 'zone'],
        ['类型', 'type'],
        ['状态', 'status'],
        ['产废点', 'sites'],
        ['设备', 'devices'],
        ['人员', 'people'],
        ['合同', 'contracts'],
        ['关联批次', 'batches'],
        ['累计签收 (吨)', (r) => esc(fmt(r.received))],
        ['操作', actions],
      ],
    }),
  )
}
