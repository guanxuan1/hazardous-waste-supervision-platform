import { kanban } from '../components/TaskBoard.js'
import { stageRows, stages } from '../domain/stages.js'
import { transportTable } from '../components/TransportTable.js'
import { jump, workArea } from '../components/shared.js'

export default function TasksPage(context) {
  const { batches } = context.data
  const rows = stageRows(batches, stages.slice(1), context.pageId)
  const columns = [['预约时段', 'slot']]
  const shortcut = jump('收运工作台', 'dispatch', '', 'primary')
  return workArea(transportTable(context, '收运任务', rows, columns, shortcut, kanban(context)))
}
