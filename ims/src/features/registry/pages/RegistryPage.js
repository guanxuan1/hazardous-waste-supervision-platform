import { btn, esc, fmt, icon, link, sum, table } from '../../../components/operations/ui.js'
import { card, deck, ribbon, priority } from '../../shared/record-cards.js'
import { workArea } from '../../logistics/components/shared.js'
import { showRecord } from '../record-actions.js'
import { companies } from '../resources/companies.js'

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

function campus(count) {
  // Floor heights encode the three linked record counts.
  const peak = Math.max(1, ...count)
  const towers = count.map((n, i) => {
    const h = n ? 12 + Math.round((n / peak) * 40) : 0
    const x = 28 + i * 33
    const y = 88 - i * 14
    return `<g transform="translate(${x} ${y})" stroke="currentColor" stroke-width=".8" fill="currentColor" stroke-linejoin="round">
      <path d="M-15 0L0 7V${7 - h}L-15 -${h}Z" fill-opacity=".28"/>
      <path d="M0 7L15 0V-${h}L0 ${7 - h}Z" fill-opacity=".1"/>
      <path d="M-15 -${h}l15 -7l15 7l-15 7Z" fill-opacity=".55" stroke="#eefeff"/>
      ${Array.from({ length: Math.floor(h / 8) }, (_, j) => `<path d="M-12 -${j * 8 + 3}l10 4.6 M3 ${1 - j * 8}l9 -4" fill="none" stroke-dasharray="2.8 1.2" opacity=".85" stroke-width="1.8"/>`).join('')}
    </g>`
  })
  return `<svg class="record-campus" viewBox="0 0 124 113" aria-hidden="true">
    <path d="M1 87L90 46L123 61L34 103Z" stroke="currentColor" fill="currentColor" fill-opacity=".1" stroke-opacity=".6"/>
    <path d="M4 93L34 107L120 67" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".48"/>
    ${towers}</svg>`
}

export default function RegistryPage(c) {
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
    ]
    return card(c, r, {
      title: r.name,
      sub: r.zone + ' · ' + r.type,
      tone: r.status === '停用' ? 'slate' : r.type === '处置单位' ? 'teal' : 'blue',
      body: `<div class="record-feature record-portfolio">
          <div><span>${icon('Layers', 16)} 关联档案</span>
          <div class="record-metrics">${metrics.map(([label, n, key]) => `<a href="#${key}/${esc(r.id)}" aria-label="${esc(r.name)}的${label}（${n}）" title="查看${label}档案"><b>${n}</b><small>${label}</small></a>`).join('')}</div></div>
          ${campus(metrics.map(([, n]) => n))}</div>
        <div class="batch-destination">${icon('Package', 15)} 关联 ${r.batches} 批 <span>累计签收 ${fmt(r.received)} 吨</span></div>`,
      foot: `<a class="record-contract" href="#contracts/${esc(r.id)}">${icon('FileCheck2', 15)} 合同 ${r.contracts} 份</a>`,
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
