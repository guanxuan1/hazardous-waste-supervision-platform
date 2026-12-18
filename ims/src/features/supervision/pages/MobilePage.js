import { inspectionCards } from '../check-cards.js'
import { btn, kpis, table, tag } from '../../../components/operations/ui.js'
import { canEdit, editRecord, showRecord } from '../../registry/record-actions.js'
import { checks } from '../../registry/resources/checks.js'

export default function MobilePage(context) {
  const editable = canEdit(checks, context)
  const rows = context.data.checks
  function actions(row) {
    const detail = btn('查看任务', () => showRecord(checks, row, context))
    const edit = editable ? btn('现场记录', () => editRecord(checks, row, context), 'ghost') : ''

    return detail + edit
  }
  const summary = kpis(
    [
      ['检查任务', rows.length, '项', 'ClipboardList'],
      ...checks.statuses.map((status) => [
        status,
        rows.filter((r) => r.status === status).length,
        '项',
        'ClipboardCheck',
      ]),
    ],
    [{}, ...checks.statuses.map((status) => ({ filter: { status } }))],
  )
  return (
    '<div class="stack lg-work">' +
    summary +
    table({
      title: '现场任务',
      rows,
      visual: inspectionCards(context, actions),
      filters: [
        ['status', '全部状态'],
        ['zone', '全部辖区'],
      ],
      columns: [
        ['检查项目', 'name'],
        ['检查对象', 'company'],
        ['检查人员', 'owner'],
        ['辖区', 'zone'],
        ['现场记录', 'note'],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }) +
    '</div>'
  )
}
