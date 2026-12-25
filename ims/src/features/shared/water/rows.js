import { btn, esc, fmt } from '../../../components/operations/ui.js'
import { actions } from './actions.js'
import { value, waterDetail } from './detail.js'
import { editable, missingFiles, nextStep } from './records.js'

const join = (...values) => values.filter(Boolean).join(' · ')
const tons = (n, digits = 2) => n == null ? '待登记' : fmt(n, digits) + ' 吨'
const line = (content, tag = 'span') =>
  content ? '<' + tag + ' title="' + esc(content) + '">' + esc(content) + '</' + tag + '>' : ''

function dataLines(r, manifest) {
  switch (r.kind) {
    case 'filing':
    case 'change':
      return [r.waterType || '待填写废水明细',
        join(r.street, r.dailyLimit ? '日限 ' + tons(r.dailyLimit) : '年批复 ' + tons(r.limit),
          r.profileVersion && 'V' + r.profileVersion + (r.effective === false ? ' 历史' : ' 生效'))]
    case 'agreement':
      return [join(r.reference, r.historical && '补录'), join(r.waterType, tons(r.contractAmount, 4) + '/年'),
        r.expiry && '有效至 ' + r.expiry]
    case 'annual':
      return [join(r.year && r.year + ' 年计划', tons(r.amount)), join(r.waterType, r.pollutants),
        r.limit != null && r.amount > r.limit && '超过年批复量 ' + tons(r.limit)]
    case 'monthly':
      return [join(r.period, '期末 ' + tons(r.closing)), '产生 ' + tons(r.generated),
        '用水 ' + fmt(r.water) + ' m³ · 用电 ' + fmt(r.power) + ' kWh']
    case 'pickup':
      return [join(r.waterType, manifest ? r.plate : '预约 ' + tons(r.amount)),
        join(r.workDay ? '作业 ' + r.workDay : r.day && '预约 ' + r.day, r.workSlot || r.slot),
        r.collected != null || manifest ? '收运 ' + tons(r.collected) + ' · 接收 ' + tons(r.received) : r.plate]
    case 'outlet':
      return [join(r.period, '处理 ' + tons(r.treated)), r.outfall,
        '排放 ' + tons(r.discharged) + ' · 回用 ' + tons(r.reuse)]
    case 'quality':
      return [join(r.year && r.year + ' 年', r.lab), r.indicators
        ? r.indicators.filter((i) => i.reading != null).length + ' 项实测 · ' + (value(r, 'indicators') || '待填写')
        : join(r.indicator, r.reading == null ? '未测' : r.reading + ' ' + r.unit),
        r.filingReceipt ? '备案回执 ' + r.filingReceipt : r.reference]
  }
}

function progress(r, profile) {
  const missing = editable(r) ? missingFiles(r, profile) : []
  const warning = join(r.status === '退回修改' && join(r.returnReason, r.returnItems),
    missing.length && '待上传 ' + missing.join('、'), r.overdue && '反馈超时', r.transferOverdue && '转运超时')
  const task = r.mine && r.taskLabel ? '待我' + r.taskLabel : nextStep(r)
  const settled = r.kind === 'pickup' && r.status === '已接收'
  const stage = settled
    ? '<span class="ww-proof">' + (r.evidence?.closed ? '已闭环' : '待闭环') + '</span>' +
      '<span class="ww-bill">' + esc(r.billing || '待对账') + '</span>' : ''
  const ready = ['合同有效', '已接收', '已登记', '已备案', '通过审核'].includes(r.status)
  const tone = warning ? 'warn' : ready ? 'done' : r.status === '草稿' && !r.requestedAt ? 'draft' : 'active'
  const due = r.taskRole && !warning && !settled
    ? join(r.recipient, r.dueDay && !r.workDay && '反馈至 ' + r.dueDay) : ''
  return '<div class="ww-state" data-tone="' + tone + '">' +
    '<div><strong>' + esc(r.status) + '</strong>' + stage + '</div>' +
    line(task, 'small') + (warning ? '<small class="ww-warn">' + esc(warning) + '</small>' : line(due, 'small')) +
    '</div>'
}

export function rowHTML(c, row, profile, manifest) {
  const number = manifest && row.manifestNo ? row.manifestNo : row.id
  const sub = join(manifest && row.manifestNo && row.id, row.destination || row.zone)
  const [main, ...rest] = dataLines(row, manifest)
  return '<article role="listitem" class="ww-grid ww-row" data-water-row="' + esc(row.id) + '">' +
    '<div class="ww-object">' + btn(esc(number), () => waterDetail(c, row), 'ww-number') +
    line(row.company, 'strong') + line(row.batchNo, 'small') + line(sub, 'small') + '</div>' +
    '<div class="ww-data">' + line(main, 'strong') + rest.map((v) => line(v, 'small')).join('') + '</div>' +
    progress(row, profile) + actions(c, row, profile, manifest) + '</article>'
}
