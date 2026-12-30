import { office } from './alert-actions.js'
import { alertCards } from './alert-cards.js'
import { esc, kpis, table, tag } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { jurisdictionRows } from '../shared/jurisdiction'
import { statuses } from './risk-overview.js'

const stamp = (r) => esc(r.events?.at(-1)?.time?.slice(5, 16) || r.date)

export function alertSummary(rows) {
  return kpis(
    statuses.map((t, i) => [
      t,
      rows.filter((r) => r.status === t).length,
      '单',
      ['ClipboardList', 'Search', 'Paperclip', 'ClipboardCheck', 'CheckCircle2'][i],
    ]),
    statuses.map((status) => ({ filter: { status } })),
  )
}

export function alertTable(c, { title, rows, actions, bindFilters }) {
  rows = jurisdictionRows(c, rows)
  const multipleZones = new Set(rows.map(r => r.zone)).size > 1
  const open = (r) => {
    const reviewing = r.status === '复核中'
    const canAct = r.handling !== '产业中心' && r.status !== '已办结' && office(c,reviewing ? '复核员' : '核查员',r)
    if (r.supplementRole && r.status==='待补证' && !canAct)
      return ghost((r.supplementRole===c.role || (r.supplementRole==='管理员' && c.role==='调度员'))?'查看并补证':'查看记录',()=>c.alert(r))
    if (r.handling !== '产业中心' && c.role === '企业经办人' && c.actorCompany === r.company)
      return ghost(r.status === '已办结' || r.referralPending ? '查看并申诉' : '查看并说明', () => c.alert(r))
    return ghost(canAct ? (reviewing ? '进入复核' : '进入核查') : '查看记录', () => c.alert(r))
  }
  return table({
    bindFilters,
    visual: alertCards(c, rows, open),
    search: '搜索工单、企业或触发条件',
    title,
    showTitle: c.page !== 'alerts' && c.page !== 'review',
    rows,
    actions,
    filters: [
      [
        'status',
        '全部状态',
        {
          values: ['未办结', ...statuses],
          initial: c.pageId === 'open' ? '未办结' : c.pageId === 'reviewing' ? '复核中' : '',
          match: (r, status) => (status === '未办结' ? r.status !== '已办结' : r.status === status),
        },
      ],
      ['level', '风险等级'],
      ...(multipleZones ? [['zone', '全部辖区']] : []),
    ],
    columns: [
      ['工单编号', 'id'],
      ['最近更新', stamp],
      ...(multipleZones ? [['辖区', 'zone']] : []),
      ['关联单位', 'company'],
      ['类型', 'type'],
      ['风险', (r) => tag(r.level)],
      ['触发条件', (r) => `<span class="cellText" title="${esc(r.reason)}">${esc(r.reason)}</span>`],
      ['状态', (r) => tag(r.status)],
      ['操作', open],
    ],
  })
}
