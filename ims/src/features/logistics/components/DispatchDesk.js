import { btn, esc, icon } from '../../../components/operations/ui.js'
import { trips } from '../domain/tripState.js'
import { routeBoard } from './RouteBoard.js'
import { batchPlanner } from './BatchPlanner.js'
import { vehicleView } from './VehicleView.js'
import { tripList } from './TripList.js'
import { jump, workArea } from './shared.js'

export function renderDispatch(c, controls) {
  const rows = trips(c, controls.focusId)
  const { view, selected, switchTo, toggle, clear } = controls
  const current = rows[0]
  const pick = (id) => {
    if (id !== c.pageId) c.go('dispatch/' + encodeURIComponent(id))
    else switchTo('detail')
  }
  const list = () => tripList(c, rows, current?.id, { ...controls, pick })
  if (view === 'vehicles') return workArea(vehicleView(c, rows, pick))
  if (view === 'plan') {
    const chosen = rows.filter((r) => selected.has(r.id))
    const planning = batchPlanner(c, chosen, {
      back: () => switchTo('detail', true),
      remove: toggle,
      apply: async (groups) => {
        const assignments = groups.flatMap(({ rows, vehicle, metric }) =>
          rows.map((r) => ({ id: r.id, plate: vehicle.plate, driver: vehicle.driver, metric })),
        )
        await c.act('assignMany', 'batches', '', { assignments })
        clear()
        pick(assignments[0].id)
      },
    })
    return workArea(planning)
  }
  if (!current)
    return workArea(
      `<section class="panel stack"><h1>暂无收运任务</h1>${jump('查看收运预约', 'booking')}</section>`,
    )
  const heading = `<div class="dispatch-heading">
   <div class="dispatch-current"><h1>${esc(current.id)} <span>·</span> ${current.phase}</h1>
     <span>${esc(current.company)}<i>／</i>${esc(current.site)}</span>
   </div>
   ${btn('任务列表' + icon('ChevronDown', 16), () => switchTo('detail', true), 'ghost compact')}
 </div>`
  return workArea(heading, routeBoard(c, current), list())
}
