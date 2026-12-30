import { esc, kpis } from '../../components/operations/ui.js'
import { recordTable } from '../registry/record-table.js'
import { card, deck, feature, facts } from '../shared/record-cards.js'

const config = {
  messages: [
    '消息卡',
    'Bell',
    (r) => [r.name, r.company, '政企协同', r.content, r.reply ? '回复 · ' + r.reply : '暂无回复'],
  ],
  reports: ['报送卡', 'FileCheck2', (r) => [r.name, r.company, '统计月份', r.period, r.note || '本机演示']],
  maintenance: [
    '设备卡',
    'Gauge',
    (r, c) => [
      r.name,
      r.company + ' · ' + r.site,
      r.type + ' · 模拟读数',
      r.reading == null || r.reading === '' ? '—' : r.reading + ' ' + (r.unit || ''),
      r.note,
      facts([
        ['上次校准', r.calibration || '未登记'],
        ['辖区', c.demoJurisdiction || r.zone],
      ]),
    ],
  ],
  interfaces: [
    '接口卡',
    'Link',
    (r) => [r.name, r.type, '接口地址 · 仅登记', r.endpoint || '待登记', r.note],
  ],
  models: ['模型卡', 'Layers', (r) => [r.name, r.type, '模型版本 · 仅登记', r.version, r.note]],
  rules: [
    '规则卡',
    'Scale',
    (r) => [r.name, r.type, '规则阈值', r.value + ' ' + (r.unit || ''), '版本 ' + r.version],
  ],
  users: ['账号卡', 'UserRound', (r) => [r.name, r.company, '演示岗位', r.role, '账号 ' + r.account]],
  logs: [
    '审计卡',
    'ClipboardList',
    (r) => [r.action, r.time, r.role + ' · ' + r.account, r.target || '—', r.note],
  ],
}

function platformCards(c, actions) {
  const [label, glyph, describe] = config[c.page]
  return deck(c, label, glyph, (r) => {
    const [title, sub, caption, main, note, extra = ''] = describe(r, c)
    const tone = /停用|离线|失败|待/.test(r.status)
      ? 'amber'
      : /启用|在线|已回复|已报送/.test(r.status)
        ? 'teal'
        : 'blue'
    return card(c, r, {
      title,
      sub,
      tone,
      body: feature(glyph, caption, main, note) + extra,
      foot: esc(r.date),
      actions: actions(r),
    })
  })
}
function metrics(rows, record) {
  const total = [record.title + '总数', rows.length, '', 'Layers']
  if (record.key === 'logs') {
    return kpis(
      [
        total,
        ['涉及账号', new Set(rows.map((r) => r.account)).size, '个', 'UserRound'],
        ['涉及岗位', new Set(rows.map((r) => r.role)).size, '个', 'ShieldCheck'],
        ['操作类型', new Set(rows.map((r) => r.action)).size, '种', 'Activity'],
      ],
      [{}, { group: 'account' }, { group: 'role' }, { group: 'action' }],
    )
  }
  const counts = record.statuses.map((status, i) => [
    status,
    rows.filter((r) => r.status === status).length,
    '',
    ['Activity', 'Gauge', 'ClipboardCheck'][i],
  ])
  if (record.key === 'users')
    counts.push(['岗位类型', new Set(rows.map((r) => r.role)).size, '种', 'ShieldCheck'])
  return kpis(
    [total, ...counts],
    [
      {},
      ...record.statuses.map((status) => ({ filter: { status } })),
      ...(record.key === 'users' ? [{ group: 'role' }] : []),
    ],
  )
}
export function platformTable(c, record, options) {
  const status = { messages: '待回复', reports: '待审核', maintenance: '在线', users: '启用' }
  return recordTable(c, record, {
    ...options,
    initialStatus: c.pageId === 'focus' ? status[c.page] : undefined,
    cards: platformCards,
    metrics,
  })
}
