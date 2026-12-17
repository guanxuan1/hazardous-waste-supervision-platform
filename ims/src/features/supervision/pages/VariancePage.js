import { delta, fmt, pct } from '../../../components/operations/ui.js'
import { handoverRows } from '../measurement-checks.js'
import { measurementTable, weightColumns } from '../measurement-table.js'

export default function VariancePage(context) {
  return measurementTable(context, {
    title: context.titles.variance,
    rows: handoverRows(context.data.batches),
    intro: '按同批次的交接净重减签收净重，绝对偏差率以交接量为分母。缺少签收记录时不计算差值。',
    columns: [...weightColumns, ['差额 (吨)', (r) => fmt(delta(r))], ['偏差率', pct]],
  })
}
