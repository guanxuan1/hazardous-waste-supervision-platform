import { tripGallery } from './TripGallery.js'
import { esc, tag } from '../../../components/operations/ui.js'
import { activeLoads, vehiclePlans } from '../domain/vehiclePlans.js'
import { routePlan } from '../domain/routePlan.js'
import { actionFor, batchColumn, companyColumn, list, statusColumn } from './BatchTable.js'
import { mapPanel } from './RouteMap.js'
import { info, jump, links, tiny } from './shared.js'
import { vehicleLoad } from './VehicleLoad.js'
import '../styles/vehicle-load.css'

export function noTrips() {
  return `<div class="panel stack"><h2>暂无可预演的任务</h2>${jump('查看收运预约', 'booking')}</div>`
}

// Only unassigned batches use a recommendation. Other stages use the saved vehicle.
export function previewTrip(r, c) {
  const plans = r.status === '待派车' ? vehiclePlans(r, c) : []
  const available = plans.find((v) => !v.problems.length)
  const vehicle = available?.v || c.data.vehicles.find((v) => v.plate === r.plate)
  const trip = routePlan(r, c, available?.busy)
  return { plans, available, vehicle, trip }
}

export function routeBoard(c, r, { trip, vehicle, available }, message, next) {
  const pending = r.status === '待派车'
  const assigned = ['已派车', '在途'].includes(r.status) && vehicle
  const busy = assigned ? activeLoads(c.data.batches, vehicle.plate, r.id) : available?.busy || []
  const chart = vehicleLoad(r, pending ? available?.v : vehicle, busy, pending ? '推荐车辆' : '执行车辆')
  const focus = `<div class="panel lg-focus">
    <div class="bar"><h2>${esc(r.id)}</h2>${tag(r.status)}</div>
    ${chart}
    <div class="lg-fields">${tiny('废物名称', r.waste)}${tiny('废物代码', r.code)}${tiny('所属园区', r.zone)}${tiny('预约日期', r.slot?.slice(0, 10))}</div>
    ${info(message)}
    <div class="bar">${next}${actionFor(r, c, 'primary')}</div>
  </div>`
  return `<div class="lg-split">${mapPanel(r, trip, c)}${focus}</div>`
}

export function tripList(c, rows, title, selectLabel, shortcut) {
  const selected = rows[0].id
  const columns = [
    batchColumn(c),
    companyColumn,
    ['车辆', 'plate'],
    ['预约时段', 'slot'],
    ['接收单位', 'destination'],
    statusColumn,
    [
      '操作',
      (row) =>
        links(row.id === selected ? tag('地图已选') : jump(selectLabel, c.page, row.id), actionFor(row, c)),
    ],
  ]
  return list(c, title, rows, columns, shortcut, undefined, {
    label: '路线图册',
    icon: 'Route',
    size: 6,
    render: (part) => tripGallery(part, c, selected, selectLabel, previewTrip, actionFor),
  })
}
