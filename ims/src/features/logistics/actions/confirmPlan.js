import { esc, sum } from '../../../components/operations/ui.js'
import { modes } from '../domain/routePlan.js'
import { tons } from '../components/shared.js'
export function confirmPlan(c, plan, controls) {
  const { groups, metric } = plan
  const count = groups.reduce((n, g) => n + g.rows.length, 0)
  const form = c.form(
    '确认批量派车',
    [],
    async () => {
      if (!c.can('调度员')) throw Error('请由调度员办理派车')
      return await controls.apply(groups)
    },
    '确认派车',
  )
  form.insertAdjacentHTML(
    'afterbegin',
    `<div class="bp-confirm">
    <strong>${modes[metric]} · ${count} 批 · ${groups.length} 辆车</strong>
    ${groups
      .map(
        ({ vehicle, rows }) => `<div>
      <b>${esc(vehicle.plate)} · ${esc(vehicle.driver)} · ${tons(sum(rows, 'amount'))}</b>
      <span>${esc(rows.map((row) => row.id).join('、'))}</span>
      <small>${esc(rows[0].slot)} · ${esc(rows[0].destination)}</small>
    </div>`,
      )
      .join('')}
    <p>确认后，以上任务将统一采用此路线策略，状态更新为已派车。</p>
  </div>`,
  )
}
