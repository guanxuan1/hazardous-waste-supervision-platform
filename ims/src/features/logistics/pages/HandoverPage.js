import { weighings } from '../components/HandoverCards.js'
import { stageRows, stages } from '../domain/stages.js'
import { stageRibbon } from '../components/StageRibbon.js'
import { transportTable } from '../components/TransportTable.js'
import { jump, tons, workArea } from '../components/shared.js'

export default function HandoverPage(context) {
  const { batches } = context.data
  const rows = stageRows(batches, ['已派车', '在途', '已签收', '已处置'], context.pageId)
  const columns = [
    ['交接量', (r) => tons(r.handover)],
    ['司机', 'driver'],
  ]
  const shortcut = jump('在途监控', 'dispatch/in-transit')
  return workArea(
    stageRibbon(context, stages.slice(2)),
    transportTable(context, '交接清单', rows, columns, shortcut, weighings(context)),
  )
}
