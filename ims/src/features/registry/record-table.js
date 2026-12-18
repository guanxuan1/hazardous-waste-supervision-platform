import { btn, esc, icon, kpis, link, table, tag } from '../../components/operations/ui.js'
import { canEdit, editRecord, removeRecord, showRecord } from './record-actions.js'
import { recordCards } from './record-cards.js'
import { priority } from '../shared/record-cards.js'

function textColumns(fields) {
  return fields.map(({ key, label }) => [
    label,
    (row) =>
      `<span class="cellText" title="${esc(row[key])}">${esc(row[key] || row[key] === 0 ? row[key] : '—')}</span>`,
  ])
}

function summaryCards(title, rows, counters, key) {
  return kpis(
    [
      [title + '总数', rows.length, '', 'Layers'],
      ...counters.map((label, index) => [
        label,
        rows.filter((row) => row[key] === label).length,
        '',
        index === 0 ? 'CircleCheck' : 'Activity',
      ]),
      ['覆盖园区', new Set(rows.map((row) => row.zone)).size, '个', 'MapPin'],
    ],
    [{}, ...counters.map((value) => ({ filter: { [key]: value } })), { group: 'zone' }],
  )
}

export function recordTable(context, record, view = {}) {
  const gallery = Boolean(view.cards) || context.feature === 'registry' || context.page === 'reagents'
  const selectedCompany =
    gallery && ['sites', 'storage', 'devices', 'people', 'contracts', 'reagents'].includes(context.page)
      ? context.data.companies.find((r) => r.id === context.pageId)
      : undefined
  const source = context.data[record.key]
  const rows = selectedCompany
    ? source.filter((r) => r.company === selectedCompany.name || r.destination === selectedCompany.name)
    : priority(source, gallery ? context.pageId : '')
  const scope = selectedCompany
    ? `<div class="record-scope"><strong>${esc(selectedCompany.name)}</strong>${link('返回企业卡', 'registry/' + selectedCompany.id)}${link('显示全部', context.page, 'compact')}</div>`
    : ''
  const editable = canEdit(record, context)
  const columns = view.columns ? [...view.columns] : textColumns(record.fields)
  const filters = [
    [
      'status',
      '全部状态',
      view.initialStatus ? { initial: view.initialStatus, values: record.statuses } : undefined,
    ],
    ...(view.filters ?? []),
  ]
  if (record.key === 'companies') filters.unshift(['type', '全部类型'])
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
  const ownerKey =
    record.key === 'contracts' && selectedCompany?.type === '处置单位' ? 'destination' : 'company'
  const initial = selectedCompany ? { [ownerKey]: selectedCompany.name, zone: selectedCompany.zone } : {}
  const needsSource = ['sites', 'reagents'].includes(record.key)
  if (editable && !(selectedCompany && needsSource && selectedCompany.type !== '产废企业')) {
    actions = view.actions
      ? view.actions(context)
      : btn(icon('Plus', 16) + '新增' + record.title, () => editRecord(record, initial, context), 'primary')
  }
  const counters = view.summary ?? (gallery ? record.statuses?.slice(0, 2) : undefined)
  const cards = view.metrics
    ? view.metrics(rows, record)
    : counters
      ? summaryCards(
          context.page === 'storage' ? '暂存设施' : record.title,
          rows,
          counters,
          record.key === 'companies' ? 'type' : 'status',
        )
      : ''
  const hint = view.note ? `<div class="hint">${icon('Info', 16)}${esc(view.note)}</div>` : ''
  const list = table({
    title: context.titles[view.page ?? record.key],
    rows,
    visual: view.cards
      ? view.cards(context, rowActions)
      : gallery
        ? recordCards(context, rowActions)
        : undefined,
    search: gallery ? '搜索名称、编号或关联信息' : undefined,
    actions,
    columns: [...columns, ['状态', (row) => tag(row.status)], ['操作', rowActions]],
    filters,
  })
  return `<div class="stack${gallery ? ' lg-work' : ''}">${scope}${cards}${hint}${list}</div>`
}
