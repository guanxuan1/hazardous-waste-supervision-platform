import { stageRows, stages } from '../domain/stages.js'
import { stageRibbon } from '../components/StageRibbon.js'
import { transportTable } from '../components/TransportTable.js'
import { jump, workArea } from '../components/shared.js'

export default function TasksPage(context) {
  const { batches } = context.data
  const rows = stageRows(batches, stages.slice(1), context.pageId)
  const columns = [['预约时段', 'slot']]
  const shortcut = jump('智能派车', 'dispatch', '', 'primary')
  return workArea(
    stageRibbon(batches, stages.slice(1, 5)),
    transportTable(context, '收运任务', rows, columns, shortcut),
  )
}
