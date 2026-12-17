import { recordTable } from '../record-table.js'
import { vehicles } from '../resources/vehicles.js'

export default function VehiclesPage(context) {
  return recordTable(context, vehicles, {
    byZone: true,
    summary: ['在线', '离线'],
  })
}
