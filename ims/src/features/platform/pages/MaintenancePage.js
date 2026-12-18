import { platformTable } from '../platform-table.js'
import { devices } from '../../registry/resources/devices.js'

export default function MaintenancePage(context) {
  return platformTable(context, devices, {
    page: 'maintenance',
    byZone: true,
    editLabel: '维护',
    note: '记录维护过程和校准日期。设备离线会生成预警，恢复后仍需核查。',
  })
}
