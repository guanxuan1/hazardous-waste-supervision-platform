import { btn, kpis, table } from '../../../components/operations/ui.js'
import { openWaterHub } from '../../shared/water/hub'
import { jurisdictionRows } from '../../shared/jurisdiction'
import { meterReview } from '../../shared/water/metering.js'
import { stationRows } from '../water-measurements.js'

export default function CrossPage(context) {
  const records = new Map(context.data.dossiers.map(r=>[r.id,r]))
  const rows = jurisdictionRows(context, stationRows(context.data.dossiers)).map(r=>{
    const {meterSummary:s,meterReview:decision}=records.get(r.id)
    return {...r,comparison:decision?'已核查':s?.status || '未登记',
      sources:s?.sources, range:s?.difference, limit:s?.limit, adopted:decision?.adopted}
  })
  const hasSource = r => !!r.source
  const images = r => r.image === '已上传'
  const pending = r => r.handover === '待企业核量'
  const head = kpis([
    ['现场核量', rows.length, '站', 'Scale'],
    ['已录计量依据', rows.filter(hasSource).length, '站', 'ClipboardCheck'],
    ['已传影像', rows.filter(images).length, '站', 'Paperclip'],
    ['待企业核量', rows.filter(pending).length, '站', 'ClipboardList'],
  ], [{}, { match: hasSource }, { match: images }, { match: pending }])
  return '<div class="stack lg-work">' + head + table({
    title: '现场计量与凭证',
    rows, search: '联单号、企业、车次或计量依据',
    filters: [['comparison','多源比对'], ['image', '现场影像'], ['handover', '企业意见'], ['zone', '辖区']],
    columns: [
      ['联单号', 'id'], ['企业', 'company'], ['车次号', 'tripNo'], ['核量日期', 'day'],
      ['废水类别', 'waterType'], ['本站实测量（吨）', 'actual'], ['计量依据', 'source'],
      ['现场影像', 'image'], ['企业意见', 'handover'],
      ['比对结果','comparison'],['来源数','sources'],['极差（吨）','range'],['限值（吨）','limit'],['核查采用（吨）','adopted'],
      ['操作', r => meterReview(context,records.get(r.id)) + btn('核对凭证', () => openWaterHub('pickup', r.id), 'ghost compact')],
    ],
  }) + '</div>'
}
