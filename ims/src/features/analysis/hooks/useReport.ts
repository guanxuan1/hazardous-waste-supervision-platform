import { useMemo } from 'react'
import { useWorkspace } from '../../supervision/stores/workspace'
import type { Operations } from '../../supervision/operations'
import { report, type Weight } from '../metrics'
import { showReportDetail, type ReportDetail } from '../report-detail'

export type ReportMetric = { field: Weight | 'alerts'; label: string; unit: '吨' | '条' }

export function useReport(context: Operations, metric: ReportMetric) {
  const scope = useWorkspace((s) => s.scope)
  const result = useMemo(() => report(context.data, scope, metric.field), [context.data, scope, metric.field])
  const show = (item: ReportDetail) => showReportDetail(context, item, metric)
  return { ...result, show, metric, date: scope.date, title: context.titles[context.page] + ' · 企业明细' }
}

export type ReportResult = ReturnType<typeof useReport>
