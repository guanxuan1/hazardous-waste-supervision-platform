import { platformTable } from '../platform-table.js'
import { logs } from '../resources.js'

export default function LogsPage(context) {
  return platformTable(context, logs, {
    filters: [['role', '全部岗位']],
  })
}
