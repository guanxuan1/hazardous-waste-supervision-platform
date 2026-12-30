import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../components/icons/Icon'
import { fmt } from '../../components/operations/controls.js'
import { variance, type WaterTrace } from './water-trace'
import type { Journey } from './trace-stages'

export function TraceJourney({
  order: b,
  steps,
  peers,
  choosePeer,
  active,
  reverse,
  flip,
  open,
  detail,
}: {
  order: WaterTrace
  steps: Journey
  peers: WaterTrace[]
  choosePeer: (id: string) => void
  active: number
  reverse: boolean
  flip: () => void
  open: (step: number) => void
  detail: () => void
}) {
  const rail = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = rail.current!
    const current = box.querySelector<HTMLElement>('.tg-expanded')
    if (current && box.scrollHeight > box.clientHeight) {
      const top = current.offsetTop
      if (top < box.scrollTop || top + current.offsetHeight > box.scrollTop + box.clientHeight)
        box.scrollTop = top - 8
    } else if (current && box.closest('.fleet-shell:not([hidden])')) {
      current.scrollIntoView({ block: 'nearest' })
    }
  }, [active, b.id, reverse, steps.length])
  useLayoutEffect(() => {
    if (active < 0) rail.current!.scrollTop = 0
  }, [b.id, reverse])
  const sequence = steps.map((step, i) => ({ step, i }))
  const diff = variance(b)
  const amounts = { 申请: b.amount, 本站实测: b.handover ?? b.verifiedAmount, 整车实收: b.received, 整车处理: b.disposed }
  if (reverse) sequence.reverse()
  return (
    <aside className="tg-journey" aria-label="处理流程">
      <header>
        <div className="tg-line">
          <strong>处理流程</strong>
          <div className="tg-switch">
            {['正向穿透', '反向溯源'].map((label, i) => (
              <button
                key={label}
                aria-pressed={reverse === !!i}
                onClick={() => {
                  if (reverse !== !!i) flip()
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="tg-line tg-ident" aria-live="polite">
          <b>{b.manifest || b.id}</b>
          <span>{b.status}</span>
          <button onClick={detail}>
            查看原单 <Icon name="ArrowUpRight" size={15} />
          </button>
        </div>
        <div className="tg-company">
          {b.company} · {b.zone}
          {b.batchNo && <small className="bi-card">批次号 {b.batchNo}</small>}
          {b.batchPending && <small data-trust="待补证">临时批次号 · {b.batchPending}待核</small>}
        </div>
        <div className="tg-weights">
          {Object.entries(amounts).map(([label, value]) => (
            <div key={label}>
              {label} (吨)
              <b className={value == null ? 'tg-waiting' : ''}>{value == null ? '待登记' : fmt(value)}</b>
            </div>
          ))}
        </div>
        <div className="tg-handover">
          <span>现场偏差 {diff == null ? '待计量' : fmt(diff) + ' 吨'}</span>
          {!b.driverView && <span>{b.billing || (b.receipt ? '待发起对账' : '待出具回执')}</span>}
        </div>
        {peers.length > 1 && (
          <nav className="tg-peers" aria-label="同车可见联单">
            <span>同车联单</span>
            {peers.map(row =>
              <button key={row.id} aria-pressed={row.id === b.id} onClick={() => choosePeer(row.id)}>
                {row.manifest || row.id}
              </button>)}
          </nav>
        )}
      </header>
      <div className="tg-rail" ref={rail}>
        {sequence.map(({ step: s, i }) => (
          <div key={s.title} className={'tg-item ' + s.state + (active === i ? ' tg-expanded' : '')}>
            <button onClick={() => open(i)} aria-expanded={active === i}>
              <span className="tg-tile">
                <Icon name={s.icon} size={21} />
              </span>
              <span className="tg-desc">
                <b>{s.title}</b>
                <small title={s.summary}>{s.summary}</small>
              </span>
              <span className="tg-state" data-trust={s.review ? '待复核' : undefined}>{s.status}</span>
              <Icon name="ChevronDown" size={14} />
            </button>
            {active === i && (
              <div className="tg-info">
                {s.info.filter(Boolean).map((line, j) => (
                  <div key={j}>{line}</div>
                ))}
                {s.event && (
                  <div>
                    {[s.event.time, s.event.role, s.event.action, s.event.note].filter(Boolean).join(' · ')}
                  </div>
                )}
                {s.card && <button className="tg-view" aria-haspopup="dialog" onClick={detail}>
                  查看原单与证据 <Icon name="Layers" size={14} />
                </button>}
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  )
}
