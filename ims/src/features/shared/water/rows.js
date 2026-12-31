import { btn, esc, fmt } from '../../../components/operations/ui.js'
import { actions } from './actions.js'
import { waterDetail } from './detail.js'
import { editable, missingFiles, nextStep } from './records.js'
import { displayName } from '../display'

const join = (...values) => values.filter(Boolean).join(' · ')
const tons = (n, digits = 3) => n == null ? '待登记' : fmt(n, digits) + ' 吨'
const line = (content, tag = 'span') =>
  content ? '<' + tag + ' title="' + esc(content) + '">' + esc(content) + '</' + tag + '>' : ''

function dataLines(r, manifest, outlet) {
  if (outlet) return [
    join(r.tripNo, r.receipt || '待出具回执'),
    join(r.destinationAfter, r.discharge),
    join(r.disposeDay, r.disposed != null && '整车处理 ' + tons(r.disposed)),
  ]
  switch (r.kind) {
    case 'filing':
    case 'change':
      return [r.waterType || '待填写废水明细',
        join(r.street, r.dailyLimit ? '日限 ' + tons(r.dailyLimit) : '年批复 ' + tons(r.limit),
          r.profileVersion && 'V' + r.profileVersion + (r.effective === false ? ' 历史' : ' 生效'))]
    case 'closure':
      return ['申请注销企业主体',r.note,r.filingReceipt]
    case 'agreement':
      return [join(r.reference, r.start), join(r.waterType, r.contractAmount != null ? tons(r.contractAmount, 4) + '/年' :
        r.items?.length ? r.items.map(item => item.waterType + ' ' + tons(item.contractAmount, 4)).join('、') : '历史签订量未登记'),
        r.expiry && '有效至 ' + r.expiry]
    case 'annual':
      return [join(r.year && r.year + ' 年计划', tons(r.amount)), r.waterType,
        join((r.exceeds || (r.limit != null && r.amount > r.limit)) && '超过年批复量', r.overContract && '超过签订量')]
    case 'pickup':
      return [join(r.waterType, manifest ? r.tripNo : '申请 ' + tons(r.amount)),
        join(r.workDay || r.day, r.workSlot || r.slot, r.station),
        join(r.collected != null && '本站 ' + tons(r.collected), r.plate)]
  }
}

function progress(r, profile, driver) {
  const missing = editable(r) ? missingFiles(r, profile) : []
  const warning = join(r.reviewFlags && '待核对 · ' + r.reviewFlags,r.status === '退回修改' && join(r.returnReason, r.returnItems),
    missing.length && '待上传 ' + missing.join('、'), r.overdue && '反馈超时', r.transferOverdue && '转运超时')
  const settled = r.kind === 'pickup' && r.status === '已接收'
  const task = r.mine && r.taskLabel ? '待我' + r.taskLabel : driver && settled ? '' : nextStep(r)
  const stage = settled && !driver
    ? '<span class="ww-proof">' + (r.evidence?.closed ? '已闭环' : '待闭环') + '</span>' +
      '<span class="ww-bill">' + esc(r.billing || '待对账') + '</span>' : ''
  const ready = ['合同有效', '已接收', '已登记', '已备案', '通过审核'].includes(r.status)
  const tone = warning ? 'warn' : ready ? 'done' : r.status === '草稿' && !r.requestedAt ? 'draft' : 'active'
  const due = r.taskRole && !warning && !settled
    ? join(r.recipient !== r.destination && r.recipient, r.dueDay && !r.workDay && '反馈至 ' + r.dueDay) : ''
  return '<div class="ww-state" data-tone="' + tone + '">' +
    '<div><strong>' + esc(r.status) + '</strong>' + stage + '</div>' +
    line(task, 'small') + (warning ? '<small class="ww-warn">' + esc(warning) + '</small>' : line(due, 'small')) +
    '</div>'
}

export function rowHTML(c, row, profile, manifest, outlet = false) {
  const number = manifest && row.manifestNo ? row.manifestNo : row.id
  const sub = join(row.legacyPickup && row.status === '已接收' && '历史联单', manifest && row.manifestNo && row.manifestNo !== row.id && row.id, displayName(row.destination) || row.zone)
  const [main, ...rest] = dataLines(row, manifest, outlet)
  return '<article role="listitem" class="ww-grid ww-row" data-water-row="' + esc(row.id) + '">' +
    '<div class="ww-object">' + btn(esc(number), () => waterDetail(c, row), 'ww-number') +
    line(displayName(row.company), 'strong') + line(sub, 'small') + '</div>' +
    '<div class="ww-data">' + line(main, 'strong') + rest.map((v) => line(v, 'small')).join('') + '</div>' +
    progress(row, profile, c.role === '驾驶员') + actions(c, row, profile, manifest || outlet) + '</article>'
}
