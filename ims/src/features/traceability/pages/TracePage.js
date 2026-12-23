import { btn, esc, icon, kv, link, tag } from '../../../components/operations/ui.js'
import { findTrace, traceModel } from '../trace-model.js'
import { quantities } from '../batch-evidence.js'
import { batchScope, batchSummary, batchTable, manifestColumn, trackingLink } from '../batch-table.js'

function evidenceSummary(b, c) {
  return `<section class="panel stack"><div class="bar"><h2>${esc(b.company)}　${tag(b.status)}</h2><div class="flex">${link('溯源图谱','traceability/'+b.id)}${btn('凭编号反查', () => findTrace(c))}${btn('全过程校验', () => traceModel(c, b.id))}${btn('查看证据链' + icon('ArrowUpRight', 16), () => c.detail(b.id), 'primary')}</div></div>
 ${kv([
   ['来源批次', b.id],
   ['产废点', b.site],
   ['联单编号', b.manifest],
   ['最终去向', b.destination],
 ])}${quantities(b)}</section>`
}

export default function TracePage(context) {
  const scope = batchScope(context)
  const batch = scope.rows[0]
  const head = batch ? evidenceSummary(batch, context) : batchSummary(scope.rows)
  const list = batchTable(context, scope, {
    title: context.titles.trace,
    reference: manifestColumn,
    detailLabel: '溯源',
    actions: trackingLink,
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
