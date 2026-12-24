import { platformTable } from '../platform-table.js'
import { reports } from '../resources.js'

export default function ReportsPage(context) {
  return platformTable(context, reports, {
    note: '报送流程在本机演示，不向外部监管系统提交。',
  })
}
