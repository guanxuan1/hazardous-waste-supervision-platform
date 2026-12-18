import { btn, esc, event, icon } from '../../../components/operations/ui.js'
import { phaseOptions } from '../domain/tripState.js'
import { list, companyColumn, actionFor } from './BatchTable.js'
import { tripGallery } from './TripGallery.js'
import { tons } from './shared.js'
import { receipt } from './RouteBoard.js'

export function tripList(c, rows, current, controls) {
  const { selected, toggle, clear, switchTo, pick } = controls
  const check = (r) =>
    r.phase === '待派车'
      ? `<input class="dispatch-pick" type="checkbox" aria-label="选择 ${esc(r.id)}" data-pick="${esc(r.id)}" ${selected.has(r.id) ? 'checked' : ''} ${event(() => toggle(r.id))}>`
      : ''
  const columns = [
    ['选择', check, { export: false }],
    [
      '批次编号',
      (r) => `<button class="lg-id" type="button" ${event(() => pick(r.id))}>${esc(r.id)}</button>`,
    ],
    companyColumn,
    ['车辆', 'plate'],
    ['预约时段', 'slot'],
    ['接收单位', 'destination'],
    ['收运量', (r) => tons(r.handover ?? r.amount)],
    ['状态', (r) => r.phase + (r.exception ? ' · 异常' : '')],
    [
      '操作',
      (r) =>
        `<div class="lg-acts">${btn(r.playback, () => pick(r.id), 'ghost compact')}
        ${btn('详情', () => c.detail(r.id), 'ghost compact')}
        ${r.phase === '已签收' ? btn('查看回单', () => receipt(r, c).open(), 'compact') : actionFor(r, c)}</div>`,
    ],
  ]
  const actions =
    (selected.size ? btn('清空', clear, 'ghost compact') : '') +
    btn(
      icon('Layers', 16) + '批量调度' + (selected.size ? ' · ' + selected.size : ''),
      () => switchTo('plan'),
      'primary',
    )
  const filters = [
    [
      'phase',
      '全部状态',
      {
        values: phaseOptions,
        initial: c.transitOnly ? '在途' : '',
        match: (row, v) => (v === '异常' ? row.exception : row.phase === v),
      },
    ],
    ['zone', '全部园区'],
  ]
  return `<section class="dispatch-list" tabindex="-1" aria-label="收运任务列表">${list(
    c,
    '收运任务',
    rows,
    columns,
    actions,
    filters,
    {
      label: '路线图册',
      focus: current,
      icon: 'Route',
      size: 6,
      render: (part) => tripGallery(part, c, current, pick, check),
    },
  )}</section>`
}
