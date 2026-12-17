import { link, table } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { declare } from '../traceability/batch-actions.js'

export function siteTable(c, { title, rows, columns, actions }) {
  function siteActions(site) {
    const trace = link('查看批次', 'trace/' + site.id)
    const update = actions ? actions(site) : ''
    const create = c.can('企业经办人') ? ghost('申报', () => declare(c, null, site.id)) : ''
    return `<div class="flex">${trace}${update}${create}</div>`
  }
  return table({
    title,
    rows,
    filters: [['zone', '全部辖区']],
    columns: [['产废企业', 'company'], ['产废点', 'name'], ...columns, ['操作', siteActions]],
  })
}
