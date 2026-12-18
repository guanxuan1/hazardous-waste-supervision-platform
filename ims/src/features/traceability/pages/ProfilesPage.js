import { fmt } from '../../../components/operations/ui.js'
import { liquidLevelRule, monitoringSummary, siteRows } from '../../monitoring/site-metrics.js'
import { siteTable } from '../../monitoring/site-table.js'

export default function ProfilesPage(context) {
  const rows = siteRows(context)
  const head = monitoringSummary(rows, liquidLevelRule(context.data.rules))
  const list = siteTable(context, {
    title: context.titles.profiles,
    rows,
    columns: [
      ['废物代码', 'code'],
      ['累计批次', 'num'],
      ['累计签收(吨)', (r) => fmt(r.got)],
      ['今日申报(吨)', (r) => fmt(r.real)],
    ],
  })
  return `<div class="stack lg-work">${head}${list}</div>`
}
