import { esc, kpis, table, tag } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'

const stamp = (r) => esc(r.events?.[0]?.time?.slice(5, 16) || r.date)

export function alertSummary(rows) {
  return kpis(
    ['待核查', '待补证', '复核中', '已办结'].map((t) => [
      t,
      rows.filter((r) => r.status === t).length,
      '单',
      'ClipboardCheck',
    ]),
  )
}

export function alertTable(c, { title, rows, actions }) {
  return table({
    title,
    rows,
    actions,
    filters: [
      ['status', '全部状态'],
      ['level', '风险等级'],
      ['zone', '全部辖区'],
    ],
    columns: [
      ['工单编号', 'id'],
      ['时间', stamp],
      ['关联单位', 'company'],
      ['类型', 'type'],
      ['风险', (r) => tag(r.level)],
      ['触发条件', (r) => `<span class="cellText" title="${esc(r.reason)}">${esc(r.reason)}</span>`],
      ['状态', (r) => tag(r.status)],
      ['操作', (r) => ghost(r.status === '已办结' ? '查看记录' : '进入核查', () => c.alert(r))],
    ],
  })
}
