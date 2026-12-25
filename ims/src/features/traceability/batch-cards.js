import { delta, esc, event, fmt, icon } from '../../components/operations/ui.js'
import { card, deck, feature, facts } from '../shared/record-cards.js'
import { trustCell } from './trust.js'

function journey(b) {
  const steps = [
    ['申报', b.amount, 'ClipboardList', b.date + ' · ' + b.site],
    ['交接', b.handover, 'Truck', b.plate || '暂无车辆信息'],
    ['签收', b.received, 'PackageCheck', b.destination || '暂无接收单位'],
    ['处置', b.disposed, 'Recycle', [b.method, b.receipt].filter(Boolean).join(' · ') || '暂无回执'],
  ]
  const current = steps.reduce((last, s, i) => (s[1] != null ? i : last), 0)
  function message(index) {
    const [name, weight, , note] = steps[index]
    return name + ' · ' + (weight == null ? '待登记' : note)
  }
  function select(e, i) {
    const panel = e.target.closest('.trace-journey')
    panel
      .querySelectorAll('button')
      .forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)))
    panel.querySelector('output').textContent = message(i)
  }
  return `<div class="trace-journey">
    <div class="trace-track" role="group" aria-label="${esc(b.id)} 各环节重量（吨）">
    ${steps
      .map(
        (
          [label, weight, glyph],
          i,
        ) => `<button type="button" data-done="${weight != null}" aria-pressed="${i === current}" ${event((e) => select(e, i))}>
        <i>${icon(glyph, 17)}</i><span>${label}</span><b>${weight == null ? '待登记' : fmt(weight) + ' 吨'}</b>
      </button>`,
      )
      .join('')}
    </div><output>${esc(message(current))}</output></div>`
}

function tone(b) {
  if (b.status === '已退回' || delta(b)) return 'amber'
  if (b.status === '已处置') return 'teal'
  if (b.status === '待审批') return 'violet'
  return 'blue'
}

function content(c, b) {
  switch (c.page) {
    case 'approval':
      return (
        feature('ClipboardList', '申报量', fmt(b.amount) + ' 吨', '申报日期 ' + b.date) +
        facts([
          ['废物代码', b.code],
          ['暂存点', b.storage],
        ])
      )
    case 'manifests':
      return (
        feature('Link', '电子联单 · 本地登记', b.manifest || '待关联', b.destination || '待指定接收单位') +
        facts([
          ['申报量', fmt(b.amount) + ' 吨'],
          ['处置回执', b.receipt || '待登记'],
          ['外部办理状态', b.manifestStatus || '未登记'],
          ['联单重量', b.manifestWeight == null ? '未登记' : fmt(b.manifestWeight) + ' 吨'],
        ])
      )
    case 'batches':
      return (
        feature('Package', '申报量', fmt(b.amount) + ' 吨', b.code + ' · ' + b.storage) +
        facts([
          ['运输车辆', b.plate || '未派车'],
          ['电子联单', b.manifest || '待关联'],
        ])
      )
    default:
      return (
        journey(b) +
        `<div class="batch-destination">${icon('Link', 15)}${esc(b.manifest || '联单待关联')}<span>${esc(b.receipt || '回执待登记')}</span></div>`
      )
  }
}

export function batchCards(c, operations) {
  const names = { approval: '审批卡', manifests: '联单卡', batches: '批次卡' }
  return deck(c, names[c.page] || '追溯链', 'Route', (b) => {
    const diff = delta(b)
    const showDiff = c.page === 'traceability'
    const foot =
      showDiff && diff != null
        ? icon('Scale', 15) + ' 交接 − 签收 ' + fmt(diff) + ' 吨'
        : icon('MapPin', 15) + esc(b.zone)
    return card(c, b, {
      title: b.company,
      sub: b.site + ' · ' + b.waste + ' · ' + b.code,
      body: content(c, b) + (showDiff ? trustCell(b) : ''),
      tone: tone(b),
      foot,
      actions: operations(b),
    })
  })
}
