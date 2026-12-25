import { link, table } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { declare } from '../traceability/batch-actions.js'
import { siteCards } from '../traceability/site-cards.js'
import { priority } from '../shared/record-cards.js'

export function siteTable(c, { title, rows, columns, actions, cards }) {
  function siteActions(site) {
    const trace = link('查看批次', 'traceability/' + site.id)
    const update = actions ? actions(site) : ''
    const create = c.can('企业经办人') ? ghost('申报', () => declare(c, null, site.id)) : ''
    return `<div class="flex">${trace}${update}${create}</div>`
  }
  const gallery = c.feature === 'traceability'
  return table({
    title,
    rows: priority(rows, gallery ? c.pageId : ''),
    visual: cards ? cards(c, siteActions) : gallery ? siteCards(c, siteActions) : undefined,
    filters: [['zone', '全部辖区']],
    columns: [['产废企业', 'company'], ['产废点', 'name'], ...columns, ['操作', siteActions]],
  })
}
