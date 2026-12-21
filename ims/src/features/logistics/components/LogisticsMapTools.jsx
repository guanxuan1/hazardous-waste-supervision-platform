import { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { DetailMap, useScrolledView } from '../../analysis/components/DetailMap'
import { useVehiclePreview } from '../../analysis/components/VehiclePreview'
import { routePlan, tripPercent } from '../domain/routePlan.js'

function RouteDetail({ frame, zoom }) {
  const viewport = useMemo(() => ({ current: frame.querySelector('.lg-canvas') }), [frame])
  const view = useScrolledView(viewport, zoom)
  return createPortal(<DetailMap view={view} points={[]} />, frame)
}

// Campus and dispatch use HTML inside OperationPage. Resolve the task on entry
// so a change of batch, route option or playback position is visible on the next hover.
export function LogisticsMapTools({ context, children }) {
  const [trip, setTrip] = useState(null)
  const [map, setMap] = useState(null)
  const { batches, vehicles, alerts } = context.data
  const [, card, actions] = useVehiclePreview(
    trip ? [trip] : [],
    alerts.filter((a) => a.status !== '已办结'),
  )
  function marker(e) {
    const el = e.target.closest('[data-vehicle-task]')
    return el && !el.contains(e.relatedTarget instanceof Node ? e.relatedTarget : null) ? el : null
  }
  function enter(e) {
    const el = marker(e)
    if (!el) return
    const row = batches.find((b) => b.id === el.dataset.vehicleTask)
    if (!row) return
    const vehicle = vehicles.find((v) => v.plate === row.plate)
    const root = el.closest('.lg-map')
    const plan = root
      ? { km: Number(el.dataset.km), mins: Number(root.dataset.minutes) }
      : routePlan(row, context)
    const records = ['已派车', '在途'].includes(row.status)
      ? batches.filter((b) => b.plate === row.plate && ['已派车', '在途'].includes(b.status))
      : [row]
    const percent = root ? parseInt(root.querySelector('output').textContent, 10) : tripPercent(row)
    const current = {
      ...row,
      plan,
      records,
      vehicle,
      percent,
      load: records.reduce((n, r) => n + (r.handover ?? r.amount), 0),
    }
    setTrip(current)
    actions.show(current, el)
  }
  function leave(e) {
    if (marker(e)) actions.leave()
  }
  function click(e) {
    actions.dismiss()
    const control = e.target.closest('[data-zoom]')
    const frame = control?.closest('.lg-mapframe.dg-base')
    if (!frame) return
    const zoom = parseFloat(frame.querySelector('.lg-plane').style.width) / 100
    setMap(zoom > 1 ? { frame, zoom } : null)
  }
  return (
    <div
      className="workspace"
      onMouseOver={enter}
      onMouseOut={leave}
      onFocus={enter}
      onBlur={leave}
      onClick={click}
    >
      {children}
      {card}
      {map?.frame.isConnected && <RouteDetail {...map} />}
    </div>
  )
}
