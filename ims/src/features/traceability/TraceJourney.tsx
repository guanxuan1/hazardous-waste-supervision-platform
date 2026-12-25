import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { delta, fmt } from '../../components/operations/controls.js'
import { TraceRecord } from './TraceRecord'
import type { Dataset } from '../supervision/api/supervision.api'
import type { Branch } from './trace-stages'

const states = { record: '已记录', pending: '待记录', related: '参考', returned: '已退回' }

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
  const checks = b.trust?.layers.flatMap((l) => l.items) ?? []
  const alert = checks.find((item) => item.status === '待复核')
  const openCase = data.alerts.find((a) => b.batchLinks?.['异常工单']?.includes(a.id) && a.status !== '已办结')
  function showLayer(name: string) {
    detail()
    for (const panel of document.querySelectorAll<HTMLDetailsElement>('#dialog .trust-panel details')) {
      panel.open = panel.dataset.layer === name
      if (panel.open) panel.querySelector('summary')?.focus()
    }
  }
  const amounts =
    b.kind === 'pickup'
      ? { 预约: b.amount, 收运: b.handover, 接收: b.received, 量差: delta(b) }
      : { 申报: b.amount, 交接: b.handover, 签收: b.received, 处置: b.disposed }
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
          {b.batchNo && <small className="bi-card">{b.batchNo}</small>}
          {b.batchPending && <small data-trust="待补证">{b.batchPending}待核 · 临时编码</small>}
        </div>
        <div className="tg-weights">
          {Object.entries(amounts).map(([label, value]) => (
            <div key={label}>
              {label} (吨)
              <b className={value == null ? 'tg-waiting' : ''}>{value == null ? '待登记' : fmt(value)}</b>
            </div>
          ))}
        </div>
        {b.trust && (
          <div className="tg-trust" aria-label="三层可信校验">
            {b.trust.layers.map((l) => (
              <button key={l.name} onClick={() => showLayer(l.name)} title={'查看' + l.name + '校验明细'}>
                <span>{l.name}</span>
                <span><b data-trust={l.status}>{l.status}</b> {l.passed}/{l.total}</span>
              </button>
            ))}
            {alert && <button className="tg-reason" onClick={detail} title={alert.detail}>
              <Icon name="TriangleAlert" size={14} />
              <span>{alert.detail}</span>
              <b>{openCase?.id || '查看详情'}</b>
            </button>}
          </div>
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
              {checks.some((x) => x.stage === s.short && x.status === '待复核')
                ? <span className="tg-state" data-trust="待复核">待复核</span>
                : <span className="tg-state">{states[s.state]}</span>}
              <Icon name="ChevronDown" size={14} />
            </button>
            {active === i && (
              <div className="tg-info">
                {s.info.filter(Boolean).map((line, j) => (
                  <div key={j}>{line}</div>
                ))}
                {s.state === 'pending' && <div data-trust="待补证">待补证 · 缺少本环节记录</div>}
                {s.state === 'returned' && <div data-trust="待复核">已退回 · 更正后需重新审批</div>}
                {s.state === 'related' && <div>参考记录未计入本批已核验证据</div>}
                {s.short === '批次' && b.batchPending && <div data-trust="待补证">{b.batchPending}待核 · 临时编码</div>}
                {checks.filter((x) => x.stage === s.short).map((x) => (
                  <div className="tg-check" key={x.name}>
                    {x.name} · <b data-trust={x.status}>{x.status}</b>
                    <div>{x.detail}</div>
                  </div>
                ))}
                {s.event && (
                  <div>
                    {[s.event.time, s.event.role, s.event.action, s.event.note].filter(Boolean).join(' · ')}
                  </div>
                )}
                {s.card && (
                  <button
                    className="tg-view"
                    aria-haspopup="dialog"
                    onClick={s.card === 'pickup' ? detail : () => setRecord(i)}
                  >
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
