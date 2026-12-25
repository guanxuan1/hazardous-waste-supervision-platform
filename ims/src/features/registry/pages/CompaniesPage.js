import { fmt, kpis, metricURL } from '../../../components/operations/ui.js'
import { companyRows, related } from '../company-links.js'
import { companyLink } from '../record-visuals.js'
import { recordTable } from '../record-table.js'
import { companies } from '../resources/companies.js'
import { forecastBySite } from '../../logistics/domain/forecast.js'

function companyMetrics(context) {
  const { companies, sites, devices, contracts } = context.data
  return kpis(
    [
      ['企业总数', companies.length, '家', 'Building2'],
      ['产废企业', companies.filter(r => r.type === '产废企业').length, '家', 'Layers'],
      ['处置单位', companies.filter(r => r.type === '处置单位').length, '家', 'Recycle'],
      ['覆盖园区', new Set(companies.map(r => r.zone)).size, '个', 'MapPin'],
      ['产废点', sites.length, '个', 'MapPin'],
      ['在线设备', devices.filter(r => r.status === '在线').length, '台', 'Activity'],
      ['生效合同', contracts.filter(r => r.status === '生效中').length, '份', 'FileCheck2'],
      ['改造建档', forecastBySite(context).filter(r => r.project).length, '个点位', 'Layers'],
    ],
    [
      {}, { filter: { type: '产废企业' } }, { filter: { type: '处置单位' } }, { group: 'zone' },
      'sites', metricURL('devices', '在线'), metricURL('contracts', '生效中'), metricURL('labs', '已建档'),
    ],
  )
}

export default function CompaniesPage(context) {
  return recordTable(context, companies, {
    rows: companyRows(context.data),
    extraColumns: [
      ['编号', 'id'],
      ...related.map(([key, label]) => [label, row => companyLink(row, key, label)]),
      ['关联批次', row => `<a href="#traceability/${encodeURIComponent(row.id)}">${row.batches}</a>`],
      ['累计签收 (吨)', row => fmt(row.received)],
    ],
    byZone: true,
    metrics: () => companyMetrics(context),
  })
}
