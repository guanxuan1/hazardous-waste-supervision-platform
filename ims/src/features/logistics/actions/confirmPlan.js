import { esc, sum } from '../../../components/operations/ui.js'
import { modes } from '../domain/routePlan.js'
import { tons } from '../components/shared.js'
export function confirmPlan(c, plan, controls) {
  const { groups, metric } = plan
  const count = groups.reduce((n, g) => n + g.rows.length, 0)
  const form = c.form(
    '确认批量派车',
    [
      {
        key: 'note',
        label: controls.changes.length ? '人工调整原因' : '调度备注',
        type: 'textarea',
        required: !!controls.changes.length,
        maxlength: 300,
        hint: controls.changes.join(' · ') || '采纳系统推荐',
      },
    ],
    async ({ note }) => {
      if (!c.can('调度员') && !groups.every(g => g.rows.every(row => row.canDispatch))) throw Error('请由调度员办理派车')
      return await controls.apply(note)
    },
    '确认派车',
  )
  form.insertAdjacentHTML(
    'afterbegin',
    `<div class="bp-confirm">
    <strong>${metric === 'balanced' ? '综合均衡' : modes[metric]} · ${count} 批 · ${groups.length} 辆车</strong>
    ${groups
      .map(
        ({ vehicle, rows, trip }) => `<div>
      <b>${esc(vehicle.plate)} · ${esc(vehicle.driver)} · ${tons(sum(rows, 'amount'))}</b>
      <span>${esc(rows.map((row) => row.id).join('、'))}</span>
      <small>${esc(rows[0].slot)} · ${esc(rows[0].destination)}</small>
      ${trip.stops.length > rows.length ? '<small>合并后将更新同车站序，请核对已有配载与执行顺序。</small>' : ''}
      <small>执行顺序　${esc(trip.stops.map((b, i) => b.id + ' ' + trip.eta[i]).join(' → '))}</small>
      <small>行驶 ${trip.drivingMinutes} 分钟 · 现场作业 ${trip.service} 分钟 · 合计 ${trip.mins} 分钟</small>
    </div>`,
      )
      .join('')}
    <p>确认后，以上任务将统一采用此路线策略，状态更新为已派车。</p>
  </div>`,
  )
}
