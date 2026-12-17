import { useWorkspace } from '../../supervision/stores/workspace'
import type { Operations } from '../../supervision/operations'
import { report, type Weight, type ReportItem } from '../metrics'
import { showReportDetail } from '../report-detail'

export type ReportMetric = { field: Weight | 'alerts'; label: string; unit: '吨' | '条' }

export function useReport(context: Operations, metric: ReportMetric) {
  const scope = useWorkspace((s) => s.scope)
  const result = report(context.data, scope, metric.field)
  const show = (item: ReportItem) => showReportDetail(context, item)
  return { ...result, show, metric, date: scope.date, title: context.titles[context.page] + ' · 企业明细' }
}
