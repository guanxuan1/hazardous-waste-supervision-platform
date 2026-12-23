import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { fmt } from '../../components/operations/controls.js'
import { TraceRecord } from './TraceRecord'
import type { Dataset } from '../supervision/api/supervision.api'
import type { Branch } from './trace-stages'

const states = { record: '已记录', pending: '待记录', related: '参考', returned: '已退回' }
const amounts = { amount: '申报', handover: '交接', received: '签收', disposed: '处置' } as const

export function TraceJourney({
  branch: { order: b, steps },
  active,
  reverse,
  flip,
  open,
  detail,
  data,
  demo,
}: {
  branch: Branch
  active: number
  reverse: boolean
  flip: () => void
  open: (step: number) => void
  data: Dataset
  demo: boolean
  detail: () => void
}) {
  const [record, setRecord] = useState<number | null>(null)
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
  }, [active, b.id, reverse])
  useLayoutEffect(() => {
    if (active < 0) rail.current!.scrollTop = 0
  }, [b.id, reverse])
  const sequence = steps.map((step, i) => ({ step, i }))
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
          <b>{b.id}</b>
          <span>{b.status}</span>
          <button onClick={detail}>
            证据链 <Icon name="ArrowUpRight" size={15} />
          </button>
        </div>
        <div className="tg-company">
          {b.company} · {b.zone}
        </div>
        <div className="tg-weights">
          {(Object.keys(amounts) as (keyof typeof amounts)[]).map((k) => (
            <div key={k}>
              {amounts[k]} (吨)
              <b className={b[k] == null ? 'tg-waiting' : ''}>{b[k] == null ? '待登记' : fmt(b[k])}</b>
            </div>
          ))}
        </div>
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
              <span className="tg-state">{states[s.state]}</span>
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
                {s.card && (
                  <button className="tg-view" aria-haspopup="dialog" onClick={() => setRecord(i)}>
                    {s.card === 'company'
                      ? '查看企业档案'
                      : s.card === 'receipt'
                        ? '查看凭证与电子联单'
                        : '查看' + s.short + '记录'}{' '}
                    <Icon name="Layers" size={14} />
                  </button>
                )}
                {s.target && (
                  <a href={'#' + s.target}>
                    {s.target.startsWith('tasks/') ? '查看收运任务' : '查看' + s.short + '记录'}{' '}
                    <Icon name="ArrowUpRight" size={14} />
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {record !== null && (
        <TraceRecord data={data} order={b} step={steps[record]} demo={demo} dismiss={() => setRecord(null)} />
      )}
    </aside>
  )
}
