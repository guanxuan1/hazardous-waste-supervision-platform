import { esc, fmt, icon, tag } from '../../../components/operations/ui.js'
import { activeLoads, vehiclePlans } from '../domain/vehiclePlans.js'
import { routePlan } from '../domain/routePlan.js'
import { actionFor, batchColumn, companyColumn, list, statusColumn } from './BatchTable.js'
import { mapPanel } from './RouteMap.js'
import { info, jump, links, tiny, tons } from './shared.js'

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

export function routeBoard(c, r, { trip, vehicle }, message, next) {
  const vehicleNote = vehicle ? `${vehicle.plate}　${vehicle.driver}` : '无可用运力'
  const used = vehicle ? activeLoads(c.data.batches, vehicle.plate, r.id) : []
  const payload = +(r.handover ?? r.amount) + used.reduce((n, x) => n + (x.handover ?? x.amount), 0)
  const focus = `<div class="panel lg-focus">
    <div class="bar"><h2>${esc(r.id)}</h2>${tag(r.status)}</div>
    <div class="lg-vehicle">${icon('Truck', 29)}<div>${r.status === '待派车' ? '推荐车辆' : '执行车辆'}<b>${esc(vehicleNote)}</b></div></div>
    <div class="lg-fields">${tiny('废物名称', r.waste)}${tiny('废物代码', r.code)}${tiny('所属园区', r.zone)}${tiny('预约日期', r.slot?.slice(0, 10))}</div>
    ${vehicle && !['已签收', '已处置'].includes(r.status) ? `<div><div class="bar"><span>${r.status === '待派车' ? '预计配载' : '车辆配载'}</span><b>${fmt(payload)} / ${tons(vehicle.capacity)}</b></div><div class="lg-meter"><i style="width:${Math.min(100, (payload / (vehicle.capacity || 1)) * 100)}%"></i></div></div>` : ''}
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
  return list(c, title, rows, columns, shortcut)
}
