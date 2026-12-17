import { recordTable } from '../record-table.js'
import { devices } from '../resources/devices.js'

export default function DevicesPage(context) {
  return recordTable(context, devices, {
    byZone: true,
    summary: ['在线', '离线'],
  })
}
