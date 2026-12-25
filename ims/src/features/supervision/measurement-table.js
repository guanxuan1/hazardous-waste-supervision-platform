import { measurementCards, measurementTone } from './check-cards.js'
import { delta, esc, fmt, kpis, table } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { raise } from './alert-actions.js'
import { traceModel } from '../traceability/trace-model.js'
import './measurement.css'

export const weightColumns = [
  ['交接 (吨)', (r) => fmt(r.handover)],
  ['签收 (吨)', (r) => fmt(r.received)],
]

function checkActions(r, c) {
  const matches = c.data.alerts.filter(a => a.batch === r.id)
  const preferred = c.page === 'variance' ? '账实偏差' : '多源计量偏差'
  const issue = matches.find(a => a.type === preferred && a.status !== '已办结') || matches[0]
  const evidence = ghost('证据', () => c.detail(r.id)) +
    (c.page === 'anomalies' ? '' : ghost('全过程校验', () => traceModel(c, r.id)))
  if (issue) return evidence + ghost('工单', () => c.alert(issue))
  return evidence + (c.can('核查员') ? ghost('转核查', () => raise(c, r)) : '')
}

function distribution(flags) {
  return `<div class="measure-summary" role="group" aria-label="校验结果分布">
    <button type="button" data-result=""><span>全部结果</span><b></b></button>
    ${flags
      .map(
        (flag) => `<button type="button" data-result="${esc(flag)}" data-tone="${measurementTone(flag)}">
          <span>${esc(flag)}</span><b></b><small></small><i aria-hidden="true"></i>
        </button>`,
      )
      .join('')}
  </div>`
}

function connectDistribution(section, apply) {
  const buttons = section.closest('.measure-view').querySelectorAll('.measure-summary button')
  for (const button of buttons) {
    button.onclick = () =>
      apply({ flag: button.getAttribute('aria-pressed') === 'true' ? '' : button.dataset.result })
  }

  // 保留指标、辖区和关键词，切换结果时仍能看到其余各类的占比。
  return (filters, filtered) => {
    const rows = filtered('flag')
    const total = rows.length
    const counts = new Map()
    for (const row of rows) counts.set(row.flag, (counts.get(row.flag) || 0) + 1)
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String((filters.flag || '') === button.dataset.result))
      const flag = button.dataset.result
      const count = flag ? counts.get(flag) || 0 : total
      button.querySelector('b').textContent = count + ' 批'
      if (!flag) continue
      const percentage = total ? (count / total) * 100 : 0
      button.querySelector('small').textContent = total ? percentage.toFixed(1) + '%' : '—'
      button.style.setProperty('--share', percentage + '%')
    }
  }
}

export function measurementTable(c, { title, rows, intro, columns }) {
  const checked = rows.filter((r) => delta(r) != null)
  const metrics = [
    ['参与分析', rows.length, '批', 'Layers'],
    ['待核对', rows.length - checked.length, '批', 'Scale'],
    ['已完成签收', checked.length, '批', 'PackageCheck'],
    ['计量偏差', checked.filter((r) => delta(r) !== 0).length, '批'],
  ]
  const targets = [
    {},
    { match: (r) => delta(r) == null },
    { match: (r) => delta(r) != null },
    { match: (r) => delta(r) != null && delta(r) !== 0 },
  ]
  const flags =
    c.page === 'anomalies'
      ? ['交接签收偏差', '申报量异常线索', '样本不足', '未发现偏差']
      : ['交接签收偏差', '待签收校验', '数量一致']
  const overview = kpis(metrics, targets)
  const list = table({
    title,
    rows,
    bindFilters: connectDistribution,
    visual: measurementCards(c, (r) => checkActions(r, c)),
    filters: [
      ['flag', '全部结果', { values: flags, initial: c.pageId === 'gap' ? '交接签收偏差' : '' }],
      ...(c.page === 'variance' ? [['ledgerGrade', '全部库存分级']] : []),
      ['zone', '全部辖区'],
    ],
    columns: [
      ['批次编号', 'id'],
      ['企业', 'company'],
      ['申报 (吨)', (r) => fmt(r.amount)],
      ...columns,
      [
        '核对结果',
        (r) => `<span class="tag measure-flag" data-tone="${measurementTone(r.flag)}">${esc(r.flag)}</span>`,
      ],
      ['操作', (r) => checkActions(r, c)],
    ],
  })
  return `<div class="stack lg-work measure-view">
    ${overview}<div class="hint">${esc(intro)}</div>${distribution(flags)}${list}
  </div>`
}
