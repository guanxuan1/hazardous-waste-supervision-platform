import { stageRows } from '../domain/stages.js'
import { noTrips, previewTrip, routeBoard, tripList } from '../components/RouteBoard.js'
import { jump, workArea } from '../components/shared.js'

export default function TrackingPage(context) {
  const rows = stageRows(context.data.batches, ['在途', '已签收', '已处置'], context.pageId)
  const batch = rows[0]
  if (!batch) return workArea(noTrips())

  const plan = previewTrip(batch, context)
  const message = '拖动时间轴可预演行程。现场位置及围栏判断需接入定位设备。'
  return workArea(
    routeBoard(context, batch, plan, message, jump('批次详情', 'trace', batch.id)),
    tripList(context, rows, '在途与历史车次', '回放', jump('末端接收', 'receive', batch.id)),
  )
}
