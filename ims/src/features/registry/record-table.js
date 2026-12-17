import { btn, esc, icon, kpis, table, tag } from '../../components/operations/ui.js'
import { canEdit, editRecord, removeRecord, showRecord } from './record-actions.js'

function textColumns(fields) {
  return fields.map(({ key, label }) => [
    label,
    (row) =>
      `<span class="cellText" title="${esc(row[key])}">${esc(row[key] || row[key] === 0 ? row[key] : '—')}</span>`,
  ])
}

function summaryCards(title, rows, counters) {
  return kpis([
    [title + '总数', rows.length, '', 'Layers'],
    ...counters.map((label, index) => [
      label,
      rows.filter((row) => row.status === label || row.type === label).length,
      '',
      index === 0 ? 'CircleCheck' : 'Activity',
    ]),
    ['覆盖园区', new Set(rows.map((row) => row.zone)).size, '个', 'MapPin'],
  ])
}

export function recordTable(context, record, view = {}) {
  const rows = context.data[record.key]
  const editable = canEdit(record, context)
  const columns = view.columns ? [...view.columns] : textColumns(record.fields)
  const filters = [['status', '全部状态'], ...(view.filters ?? [])]
  if (view.byZone) {
    columns.splice(1, 0, ['辖区', 'zone'])
    filters.unshift(['zone', '全部辖区'])
  }
  function rowActions(row) {
    const detail = btn('详情', () => showRecord(record, row, context), 'ghost')
    const edit = editable
      ? btn(view.editLabel ?? '编辑', () => editRecord(record, row, context), 'ghost')
      : ''
    const remove =
      editable && context.role === '演示管理员' && (record.canDelete?.(row) ?? true)
        ? btn('删除', () => removeRecord(record, row, context), 'ghost warn')
        : ''
    return `<div class="flex">${detail}${edit}${remove}</div>`
  }
  let actions = ''
  if (editable) {
    actions = view.actions
      ? view.actions(context)
      : btn(icon('Plus', 16) + '新增' + record.title, () => editRecord(record, {}, context), 'primary')
  }
  const cards = view.summary ? summaryCards(record.title, rows, view.summary) : ''
  const hint = view.note ? `<div class="hint">${icon('Info', 16)}${esc(view.note)}</div>` : ''
  const list = table({
    title: context.titles[view.page ?? record.key],
    rows,
    actions,
    columns: [...columns, ['状态', (row) => tag(row.status)], ['操作', rowActions]],
    filters,
  })
  return `<div class="stack">${cards}${hint}${list}</div>`
}
