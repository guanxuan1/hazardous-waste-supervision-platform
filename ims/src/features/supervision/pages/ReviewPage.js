import { details as reviewModel } from '../../platform/model-register.js'
import { ruleDetails } from '../../platform/rule-review.js'
import { btn, esc } from '../../../components/operations/ui.js'
import { riskOrder } from '../risk-overview.js'
import { alertSummary, alertTable } from '../alert-table.js'

export default function ReviewPage(context) {
  const rows = [...context.data.alerts].sort(
    (a, b) => Number(b.status === '复核中') - Number(a.status === '复核中') || riskOrder(a, b),
  )
  const head = alertSummary(rows)
  const list = alertTable(context, {
    title: context.titles.review,
    rows,
  })
  const pending = [
    ...context.data.rules.filter(r => r.pending && ((r.flowState==='待审批' && context.role==='审批员') ||
      (r.flowState==='待评估' && context.role==='复核员'))).map(r=>btn(esc(r.name+' · '+r.flowState),()=>ruleDetails(context,r))),
    ...context.data.models.filter(r=>r.status==='待复核' && context.role==='复核员' &&
      context.current.account!==r.submittedBy).map(r=>btn(esc(r.name+' · '+r.version+' · 待复核'),()=>reviewModel(context,r))),
  ]
  const checks = pending.length ? '<section class="gridcard"><h3>待核对的规则与模型版本</h3>'+pending.join(' ')+'</section>' : ''
  return `<div class="stack lg-work">${head}${checks}${list}</div>`
}
