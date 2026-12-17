import { stageRows } from '../domain/stages.js'
import { noTrips, previewTrip, routeBoard, tripList } from '../components/RouteBoard.js'
import { jump, workArea } from '../components/shared.js'

function recommendation({ plans, available }) {
  if (available?.busy.length) {
    const ids = available.busy.map((row) => row.id).join('、')
    return `与 ${ids} 同去向、同品类、同时段，建议拼车。`
  }
  if (!plans.length) return '可查看批次进度和派车记录。'
  const count = plans.filter((plan) => !plan.problems.length).length
  return `${count} 辆符合条件。派车前可核对载重、品类、时窗及冲突。`
}

export default function DispatchPage(context) {
  const rows = stageRows(context.data.batches, ['待派车', '已派车', '在途'], context.pageId)
  const batch = rows[0]
  if (!batch) return workArea(noTrips())

  const plan = previewTrip(batch, context)
  return workArea(
    routeBoard(context, batch, plan, recommendation(plan), jump('任务列表', 'tasks')),
    tripList(context, rows, '收运任务', '预演', jump('路径优化', 'routes', batch.id)),
  )
}
