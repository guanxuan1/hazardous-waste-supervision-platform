import { fmt } from '../../../components/operations/ui.js'
import { handoverRows } from '../measurement-checks.js'
import { measurementTable, weightColumns } from '../measurement-table.js'

export default function CrossPage(context) {
  return measurementTable(context, {
    title: context.titles.cross,
    rows: handoverRows(context.data.batches),
    intro: '在批次证据的“全过程校验”中查看五源读数、采集窗口及标定依据。演示数据由人工登记，未接入真实设备。',
    columns: [...weightColumns, ['处置 (吨)', (r) => fmt(r.disposed)],
      ['五源有效', r => (r.evidence?.validSources ?? 0) + ' / 5'],
      ['三源比对', r => r.evidence?.conflict ? '冲突待复核' : r.evidence?.calibrated ? '未超限' : '待补证']],
  })
}
