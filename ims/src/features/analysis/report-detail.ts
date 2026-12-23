import type { Operations } from '../supervision/operations'
import type { ReportItem } from './metrics'
import type { ReportMetric } from './hooks/useReport'
import { modal, btn, tag, esc, fmt } from '../../components/operations/ui.js'

export type ReportDetail = Pick<ReportItem, 'name' | 'list'> & Partial<Pick<ReportItem, 'issues'>>

export function showReportDetail(c: Operations, { name, list, issues }: ReportDetail, metric: ReportMetric) {
  const field = metric.field === 'alerts' ? 'amount' : metric.field
  const label = metric.field === 'alerts' ? '申报量' : metric.label
  const batches = list.map((b) => {
    const weight = b[field] == null ? '—' : fmt(b[field]) + ' 吨'
    return btn(
      esc(b.id) +
        '　' +
        esc(b.company) +
        '　' +
        esc(b.waste) +
        '　' +
        esc(label) +
        ' ' +
        weight +
        '　' +
        tag(b.status),
      () => c.detail(b.id),
      'hit',
    )
  })
  const alerts = issues?.map((a) =>
    btn(esc(a.id) + '　' + esc(a.type) + '　' + tag(a.status), () => c.alert(a), 'hit'),
  )
  const records = '<h3>批次（' + list.length + '）</h3>' + batches.join('')
  const warnings = alerts ? '<h3>预警（' + alerts.length + '）</h3>' + alerts.join('') : ''
  modal(name + '　明细', metric.field === 'alerts' ? warnings + records : records + warnings)
}
