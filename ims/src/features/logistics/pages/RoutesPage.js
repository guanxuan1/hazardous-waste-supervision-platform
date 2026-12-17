import { mode, routePlan } from '../domain/routePlan.js'
import { stageRows } from '../domain/stages.js'
import { noTrips, previewTrip, routeBoard, tripList } from '../components/RouteBoard.js'
import { jump, workArea } from '../components/shared.js'

export default function RoutesPage(context) {
  const rows = stageRows(context.data.batches, ['待派车', '已派车', '在途'], context.pageId)
  const batch = rows[0]
  if (!batch) return workArea(noTrips())

  const plan = previewTrip(batch, context)
  const { trip, available } = plan
  const other = routePlan(batch, context, available?.busy, mode === 'km' ? 'mins' : 'km')
  const routeText =
    trip.nodes.join() === other.nodes.join()
      ? '两种策略的建议路线一致。'
      : `另一方案约 ${other.km.toFixed(1)} 公里，用时 ${other.mins} 分钟。`
  const message = routeText + '按园区示意路网计分，不含现场装卸时间。'
  return workArea(
    routeBoard(context, batch, plan, message, jump('任务列表', 'tasks')),
    tripList(context, rows, '收运任务', '预演', jump('智能派车', 'dispatch', batch.id)),
  )
}
