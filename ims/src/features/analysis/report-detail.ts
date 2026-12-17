import type { Operations } from '../supervision/operations'
import type { ReportItem } from './metrics'
import { modal, btn, tag, esc, fmt } from '../../components/operations/ui.js'

export function showReportDetail(c: Operations, r: ReportItem) {
  modal(
    r.name + '　明细',
    '<h3>批次（' +
      r.list.length +
      '）</h3>' +
      r.list
        .map((b) =>
          btn(
            esc(b.id) + '　' + esc(b.waste) + '　' + fmt(b.amount) + ' 吨　' + tag(b.status),
            () => c.detail(b.id),
            'hit',
          ),
        )
        .join('') +
      '<h3>预警（' +
      r.alerts +
      '）</h3>' +
      r.issues
        .map((a) => btn(esc(a.id) + '　' + esc(a.type) + '　' + tag(a.status), () => c.alert(a), 'hit'))
        .join(''),
  )
}
