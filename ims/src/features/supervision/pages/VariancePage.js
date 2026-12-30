import { btn, kpis, table } from '../../../components/operations/ui.js'
import { openWaterHub } from '../../shared/water/hub'
import { jurisdictionRows } from '../../shared/jurisdiction'
import { stationRows } from '../water-measurements.js'

export default function VariancePage(context) {
  const rows = jurisdictionRows(context, stationRows(context.data.dossiers))
  const gap = r => r.difference != null && r.difference !== 0
  const more = r => r.difference > 0
  const less = r => r.difference < 0
  const head = kpis([
    ['现场核量', rows.length, '站', 'Scale'],
    ['有偏差', rows.filter(gap).length, '站', 'ClipboardList'],
    ['高于申请量', rows.filter(more).length, '站', 'ArrowUpRight'],
    ['低于申请量', rows.filter(less).length, '站', 'Minus'],
  ], [{}, {match: gap}, {match: more}, {match: less}])
  return '<div class="stack lg-work">' + head + table({
    title: '现场偏差分析',
    showTitle: false,
    rows, search: '联单号、企业、车次或偏差原因',
    filters: [
      ['assessment', '偏差情况', { values: ['有偏差', '无偏差', '高于申请量', '低于申请量', '缺少申请量'],
        initial: context.pageId === 'gap' ? '有偏差' : '', match: (r, v) => v === '有偏差' ? gap(r) : r.assessment === v }],
      ['zone', '辖区'],
    ],
    columns: [
      ['联单号', 'id'], ['企业', 'company'], ['车次号', 'tripNo'], ['废水类别', 'waterType'],
      ['申请量（吨）', 'amount'], ['本站实测量（吨）', 'actual'], ['实测减申请（吨）', 'difference'],
      ['偏差原因', 'reason'], ['企业意见', 'handover'],
      ['操作', r => btn('查看原单', () => openWaterHub('pickup', r.id), 'ghost compact')],
    ],
  }) + '</div>'
}
