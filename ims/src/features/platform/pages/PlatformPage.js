import { esc, icon, link, table } from '../../../components/operations/ui.js'
import { workArea } from '../../logistics/components/shared.js'
import { ribbon } from '../../shared/record-cards.js'

const services = [
  ['messages', 'Bell', '协同办公', '本地消息'],
  ['reports', 'FileCheck2', '协同办公', '模拟报送'],
  ['maintenance', 'Gauge', '系统运维', '模拟读数'],
  ['interfaces', 'Link', '系统运维', '接口登记'],
  ['models', 'Layers', '校验配置', '模型登记'],
  ['rules', 'Scale', '校验配置', '规则配置'],
  ['users', 'UserRound', '安全管理', '岗位账号'],
  ['logs', 'ClipboardList', '安全管理', '本地审计'],
]

function stateTone(status) {
  if (/停用|失败|离线/.test(status)) return 'red'
  if (status === '草稿') return 'gray'
  if (status === '已发送') return 'violet'
  if (/待|维护/.test(status)) return 'orange'
  if (/未接入/.test(status)) return 'gray'
  return 'blue'
}
function tile({ id, title, glyph, note, count, states }) {
  return `<a class="service-tile" href="#${id}">
    <span class="service-title">${icon(glyph, 20)}${esc(title)}${icon('ArrowUpRight', 18)}</span>
    <span class="service-total"><b>${count}</b> 条<small>${note}</small></span>
    <span class="service-meter" aria-hidden="true">${states.map(([key, num]) => `<i data-color="${stateTone(key)}" style="flex:${num}"></i>`).join('')}</span>
    <span class="service-legend">${states.map(([key, num]) => `<span data-color="${stateTone(key)}">${esc(key)} <b>${num}</b></span>`).join('') || '暂无记录'}</span>
  </a>`
}
export default function PlatformPage(c) {
  const d = c.data
  const count = (rows, key) => rows.filter((r) => r.status === key).length
  const head = ribbon([
    ['messages/focus', 'Bell', '待回复消息', count(d.messages, '待回复'), '条'],
    ['reports/focus', 'FileCheck2', '待审核报送', count(d.reports, '待审核'), '份'],
    ['maintenance/focus', 'Gauge', '在线设备', count(d.devices, '在线'), '台'],
    ['users/focus', 'UserRound', '启用账号', count(d.users, '启用'), '个'],
  ])
  const rows = services.map(([id, glyph, category, note]) => {
    const source = d[id === 'maintenance' ? 'devices' : id]
    const states = Array.from(new Set(source.map((r) => r.status)), (key) => [key, count(source, key)])
    return { id, title: c.titles[id], glyph, category, note, count: source.length, states }
  })
  return workArea(
    head,
    table({
      title: '平台服务',
      rows,
      actions: link('按角色办理', 'services', 'primary'),
      search: '搜索功能或状态',
      filters: [['category', '全部分类']],
      visual: {
        key: 'record-view:platform',
        label: '服务卡',
        icon: 'Layers',
        render: (part) => `<div class="lg-visual service-grid">${part.map(tile).join('')}</div>`,
      },
      columns: [
        ['功能', 'title'],
        ['分类', 'category'],
        ['说明', 'note'],
        ['记录总数', 'count'],
        ['状态分布', (r) => r.states.map(([key, n]) => esc(key) + ' ' + n).join(' · ')],
        ['操作', (r) => link('进入', r.id)],
      ],
    }),
  )
}
