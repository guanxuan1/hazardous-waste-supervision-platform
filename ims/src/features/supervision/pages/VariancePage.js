import { delta, fmt, pct, tag } from '../../../components/operations/ui.js'
import { handoverRows, lastInventory } from '../measurement-checks.js'
import { measurementTable, weightColumns } from '../measurement-table.js'

export default function VariancePage(context) {
  return measurementTable(context, {
    title: context.titles.variance,
    rows: handoverRows(context.data.batches).map(b => ({
      ...b, ledgerGrade: lastInventory(b)?.grade || '待登记',
    })),
    intro: '库存偏离率按（账面应结 − 实存）÷ 账面应结计算。试运行按绝对值分级，非零至 10% 提示，超过 10% 至 30% 核查，更高时要求说明。动态规则以批次快照为准。交接与签收另按交接量核对。',
    columns: [...weightColumns, ['交签差额 (吨)', (r) => fmt(delta(r))], ['交签偏差率', pct],
      ['库存偏离率', r => lastInventory(r)?.ratePct == null ? '—' : lastInventory(r).ratePct + '%'],
      ['库存分级', r => tag(r.ledgerGrade)]],
  })
}
