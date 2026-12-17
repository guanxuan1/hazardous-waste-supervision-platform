import { fmt } from '../../../components/operations/ui.js'
import { handoverRows } from '../measurement-checks.js'
import { measurementTable, weightColumns } from '../measurement-table.js'

export default function CrossPage(context) {
  return measurementTable(context, {
    title: context.titles.cross,
    rows: handoverRows(context.data.batches),
    intro: '核对申报、交接、签收和处置数量。未接入同步液位、流量和定位原始数据，缺测项保留为空。',
    columns: [...weightColumns, ['处置 (吨)', (r) => fmt(r.disposed)]],
  })
}
