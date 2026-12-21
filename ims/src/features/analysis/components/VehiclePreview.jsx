import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../components/icons/Icon'
import { amount } from '../screen/screenData'
import '../styles/vehicle-preview.css'

function VehicleCard({ target, trip, issues, progress, id, cancel, leave, dismiss }) {
  const ref = useRef(null)
  const water = trip.kind === 'water',
    history = trip.kind === 'history'
  const vehicle = trip.vehicle,
    plan = water ? trip : trip.plan
  const records = trip.records || [trip]
  const percent = !water && progress?.plate === trip.plate ? progress.percent : trip.percent
  const status = history ? '历史回放' : trip.status
  useLayoutEffect(() => {
    const el = ref.current
    function place() {
      if (!target.isConnected) return dismiss()
      const r = target.getBoundingClientRect(),
        label = target.querySelector('[data-plate]')?.getBoundingClientRect()
      const w = el.offsetWidth,
        h = el.offsetHeight
      el.style.pointerEvents = el.scrollHeight > el.clientHeight ? 'auto' : 'none'
      const left = Math.min(r.left, label?.left ?? r.left),
        right = Math.max(r.right, label?.right ?? r.right)
      const x =
        right + w + 22 < window.innerWidth
          ? right + 12
          : left > w + 22
            ? left - w - 12
            : (window.innerWidth - w) / 2
      const y =
        x < right && x + w > left
          ? r.top > h + 20
            ? r.top - h - 10
            : Math.max(r.bottom, label?.bottom ?? 0) + 10
          : r.top + r.height / 2 - h / 2
      el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px'
      el.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(el)
    window.addEventListener('resize', place)
    function scroll(e) {
      if (!el.contains(e.target)) dismiss()
    }
    function key(e) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        dismiss()
      }
    }
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('keydown', key, true)
    document.addEventListener('fullscreenchange', dismiss)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('fullscreenchange', dismiss)
    }
  }, [target, dismiss])
  return createPortal(
    <div
      id={id}
      role="tooltip"
      ref={ref}
      className={'dg-vehicle-card' + (water ? ' is-water' : trip.status === '已派车' ? ' is-waiting' : '')}
      onMouseEnter={cancel}
      onMouseLeave={leave}
    >
      <div className="dv-head">
        <Icon name={water ? 'Droplets' : 'Truck'} size={20} />
        <strong>{trip.plate || '未登记车牌'}</strong>
        <span>{status}</span>
      </div>
      <div className="dv-summary">
        <div>
          驾驶员<b>{trip.driver || vehicle?.driver || '未登记'}</b>
        </div>
        <div>
          {water ? '收运量' : '任务量'}
          <b>{amount(water ? trip.collected : trip.load)} 吨</b>
        </div>
        <div>
          核载<b>{vehicle?.capacity != null ? amount(vehicle.capacity) + ' 吨' : '—'}</b>
        </div>
      </div>
      <div className="dv-route">
        <span>
          {!history && vehicle?.status ? '车辆' + vehicle.status + ' · ' : ''}
          {plan ? plan.km.toFixed(1) + ' km · 约 ' + Math.ceil(plan.mins) + ' 分钟' : '暂无路线'}
        </span>
        {percent != null && <b>{percent}%</b>}
      </div>
      {percent != null && (
        <div className="dv-bar">
          <i style={{ width: percent + '%' }} />
        </div>
      )}
      <div className="dv-title">
        {water ? '收水联单' : '运输任务 · ' + records.length + ' 批'}
        <span>模拟数据</span>
      </div>
      {records.map((b) => {
        const alerts = issues.filter((a) => a.batch === b.id || a.source === b.id)
        return (
          <div className="dv-task" key={b.id}>
            <div className="dv-code">
              <b>{b.id}</b>
              <span>{b.status}</span>
            </div>
            <div className="dv-stops">
              <div>{b.company}</div>
              <div>{b.destination}</div>
            </div>
            <div>
              {b.waterType || b.waste || b.name}　{amount(water ? b.collected : (b.handover ?? b.amount))} 吨
              {b.code ? ' · ' + b.code : ''}
            </div>
            <div>
              预约　{water ? b.day + ' ' : ''}
              {b.slot || '未登记'}
            </div>
            {b.manifest && <div>联单　{b.manifest}</div>}
            {water && <div>接收　{b.received != null ? amount(b.received) + ' 吨' : '待接收'}</div>}
            {alerts.map((a) => (
              <div className="dv-alert" key={a.id}>
                {a.level} · {a.name}　{a.id}
              </div>
            ))}
          </div>
        )
      })}
    </div>,
    document.fullscreenElement || document.body,
  )
}

// Keep hover outside the clipped map and refresh its data from the current snapshot.
export function useVehiclePreview(trips, issues, progress) {
  const [anchor, setAnchor] = useState(null)
  const id = useId()
  const timer = useRef()
  const cancel = () => clearTimeout(timer.current)
  const dismiss = () => {
    cancel()
    setAnchor(null)
  }
  const leave = () => {
    cancel()
    timer.current = setTimeout(() => setAnchor(null), 160)
  }
  useEffect(() => cancel, [])
  const trip = anchor && trips.find((t) => t.id === anchor.id && t.kind === anchor.kind)
  useLayoutEffect(() => {
    if (anchor && (!trip || !anchor.el.isConnected)) dismiss()
  })
  function show(t, el) {
    cancel()
    setAnchor({ id: t.id, kind: t.kind, el })
  }
  function bind(t) {
    function enter(e) {
      show(t, e.currentTarget)
    }
    return {
      onMouseEnter: enter,
      onMouseMove: (e) => {
        if (!anchor) enter(e)
      },
      onMouseLeave: leave,
      onFocus: (e) => {
        if (e.currentTarget.matches(':focus-visible')) enter(e)
      },
      onBlur: leave,
      onClickCapture: dismiss,
      onWheel: dismiss,
      'aria-describedby': trip && trip.id === t.id && trip.kind === t.kind ? id : undefined,
    }
  }
  return [
    bind,
    trip ? (
      <VehicleCard
        target={anchor.el}
        trip={trip}
        id={id}
        issues={issues}
        progress={progress}
        cancel={cancel}
        leave={leave}
        dismiss={dismiss}
      />
    ) : null,
    { show, leave, dismiss },
  ]
}
