import { btn, esc, icon, kpis, link, table, tag } from '../../components/operations/ui.js'
import { canEdit, editRecord, removeRecord, showRecord } from './record-actions.js'
import { assess, profiles } from './archive-profile.js'
import { bindProfile, profileBand, profileFilter } from './profile-view.js'
import { recordCards } from './record-cards.js'
import { priority } from '../shared/record-cards.js'

function textColumns(fields) {
  return fields.map(({ key, label }) => [
    label,
    (row) =>
      `<span class="cellText" title="${esc(row[key])}">${esc(row[key] || row[key] === 0 ? row[key] : '—')}</span>`,
  ])
}

const searchHints = {
  companies: '搜索企业、编号或联系人',
  sites: '搜索产废点、企业或废物代码',
  storage: '搜索暂存点、产废点或企业',
  vehicles: '搜索车牌、驾驶员或废物代码',
  people: '搜索姓名、岗位或单位',
  devices: '搜索设备、安装位置或单位',
  wastes: '搜索品类、属性、代码或包装',
  contracts: '搜索合同名称、编号或签约单位',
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
  const source = view.rows ?? context.data[record.key]
  const scoped = selectedCompany
    ? source.filter((r) => r.company === selectedCompany.name || r.destination === selectedCompany.name)
    : priority(source, gallery ? context.pageId : '')
  const check = context.feature === 'registry' && profiles[record.key]
  const rows = check ? scoped.map(row => assess(context, row)) : scoped
  const scope = selectedCompany
    ? `<div class="record-scope"><strong>${esc(selectedCompany.name)}</strong>${link('返回企业卡', 'companies/' + selectedCompany.id)}${link('显示全部', context.page, 'compact')}</div>`
    : ''
  const editable = canEdit(record, context)
  const columns = view.columns ? [...view.columns] : textColumns(record.fields)
  if (view.extraColumns) columns.push(...view.extraColumns)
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
  if (check) {
    filters.push(profileFilter)
    if (record.key !== 'companies') columns.unshift(['编号', 'id'])
    columns.splice(2, 0, ['核对提示', 'focus'], ['资料', 'coverage'], ['待补录项', row => `<span class="cellText" title="${esc(row.missing.join('、'))}">${esc(row.missing.join('、') || '—')}</span>`])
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
    search: gallery ? searchHints[context.page] || '搜索名称、编号或关联信息' : undefined,
    actions,
    bindFilters: check ? bindProfile(context.page, row => showRecord(record, row, context)) : undefined,
    columns: [...columns, ['状态', (row) => tag(row.status)], ['操作', rowActions]],
    filters,
  })
  return `<div class="stack${gallery ? ' lg-work' : ''}">${scope}${cards}${check ? profileBand(context.page) : ''}${hint}${list}</div>`
}
