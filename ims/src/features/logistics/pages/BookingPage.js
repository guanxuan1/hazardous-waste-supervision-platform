import { appointments } from '../components/BookingCards.js'
import { stageRows, stages } from '../domain/stages.js'
import { stageRibbon } from '../components/StageRibbon.js'
import { transportTable } from '../components/TransportTable.js'
import { jump, workArea } from '../components/shared.js'

export default function BookingPage(context) {
  const { batches } = context.data
  const rows = stageRows(batches, ['已批准', '待派车', '已派车'], context.pageId)
  const columns = [['预约时段', 'slot']]
  const shortcut = jump('去申报', 'approval', '', 'primary')
  return workArea(
    stageRibbon(context, stages.slice(0, 4)),
    transportTable(context, '收运预约', rows, columns, shortcut, appointments(context)),
  )
}
