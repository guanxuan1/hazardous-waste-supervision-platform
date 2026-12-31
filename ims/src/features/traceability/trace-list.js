import { btn, fmt, link, table, tag } from '../../components/operations/ui.js'
import { waterDetail } from '../shared/water/detail.js'
import { variance } from './water-trace'
import { displayName } from '../shared/display'
import { canVisit } from '../../router/audience'

const tonnes = value => value == null ? '—' : fmt(value)

export default function renderList(c, rows) {
  return table({
    title: '收水联单追溯',
    rows,
    search: '搜索联单、企业、批次、车次或回执',
    filters: [
      ['status', '全部状态'],
      ...(c.demoJurisdiction ? [] : [['zone', '全部辖区']]),
    ],
    actions: canVisit(c.current ?? c.role, 'water/manifest') ? link('收水联单', 'water/manifest') : '',
    columns: [
      ['联单号', 'manifest'],
      ['批次号', 'batchNo'],
      ['产废企业', r => displayName(r.company)],
      ['废水类别', 'waterType'],
      ['申请量 (吨)', r => tonnes(r.amount)],
      ['本站实测 (吨)', r => tonnes(r.handover ?? r.verifiedAmount)],
      ['现场偏差 (吨)', r => tonnes(variance(r))],
      ['车次号', 'tripNo'],
      ['处置企业', r => displayName(r.destination)],
      ['接收编号', 'receiveId'],
      ['处理回执', 'receipt'],
      ...(c.role === '驾驶员' ? [] : [['对账状态', 'billing']]),
      ['收运状态', r => tag(r.status)],
      ['操作', r => link('溯源球', 'traceability/' + r.id, 'compact') +
        btn('原单', () => waterDetail(c, r), 'compact')],
    ],
  })
}
