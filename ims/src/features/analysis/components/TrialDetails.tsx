import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { csv } from '../../../components/operations/ui.js'
import type { View } from '../../supervision/operations'
import { openWaterHub } from '../../shared/water/hub'
import { entries, type Entry, type Detail } from '../../workspace/ledger'
import { needsAttention, proofInfo, type Trial, type Metric } from '../trial'

const statuses = {
  archive: '待完善',
  meter: '待补证',
  manifest: '待确认',
  proof: '逾期',
  review: '未办结',
  rule: '已命中',
}
function result(m: Metric, r: Detail) {
  return m.key === 'proof'
    ? r.ok
      ? '按时回传'
      : r.result === '未回传'
        ? '逾期未回传'
        : '逾期回传'
    : r.result
}

export function TrialDetails({
  context: c,
  report,
  metric: m,
  close,
  initial,
}: View & {
  report: Trial
  metric: Metric
  close: () => void
  initial?: 'all' | 'focus' | 'excluded'
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, search] = useState('')
  const attention = m.rows.filter((r) => needsAttention(m, r))
  const [tab, choose] = useState(
    initial ?? (attention.length ? 'focus' : !m.rows.length && m.excluded.length ? 'excluded' : 'all'),
  )
  const excluded = tab === 'excluded'
  const raw = excluded ? m.excluded : tab === 'focus' ? attention : m.rows
  const source = new Map(entries(c.data).map((item) => [item.id, item]))
  const alerts = new Map(report.alerts.map((a) => [a.id, a]))
  const getOrder = (r: Detail) => {
    const a = alerts.get(r.id)
    return a ? source.get(a.batch || a.source || '') : source.get(r.id)
  }
  const rows = raw.filter((r) => {
    const order = getOrder(r)
    return [r.id, r.label, r.result, order?.id, order?.manifest, order?.receipt]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  function open(r: Entry) {
    if (r.kind === 'pickup') openWaterHub('evidence', r.id)
    else c.detail(r.id)
  }
  const focusText = m.key === 'orders' || m.key === 'dispatch' ? '' : statuses[m.key]
  const status = (r: Detail) => (excluded ? r.result : result(m, r))
  return (
    <dialog
      ref={dialog}
      className="trial-drawer"
      aria-labelledby="trial-title"
      onCancel={close}
      onClick={(e) => {
        if (
          e.detail &&
          e.target === e.currentTarget &&
          e.clientX < e.currentTarget.getBoundingClientRect().left
        )
          close()
      }}
    >
      <header>
        <div className="tr-line">
          <h2 id="trial-title">{m.name}</h2>
          <button aria-label="关闭明细" onClick={close}>
            <Icon name="X" />
          </button>
        </div>
        <div className="tr-total">
          <strong>{m.value === '不适用' ? '—' : m.value}</strong> {m.base}
        </div>
        <p>{m.formula}</p>
        <div className="tr-tools">
          <input
            type="search"
            aria-label="搜索指标明细"
            placeholder="搜索企业、编号、联单或回执"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button
            disabled={!rows.length}
            onClick={() =>
              csv(m.name + '-' + (excluded ? '未计入' : '明细'), [
                ['编号', '核对依据', '结果', '订单编号', '原始记录'],
                ...rows.map((r) => [r.id, r.label, status(r), getOrder(r)?.id || '', r.result]),
              ])
            }
          >
            <Icon name="Download" size={15} />
            导出
          </button>
        </div>
        <nav>
          {focusText && (
            <button aria-pressed={tab === 'focus'} onClick={() => choose('focus')}>
              {focusText} {attention.length}
            </button>
          )}
          <button aria-pressed={tab === 'all'} onClick={() => choose('all')}>
            {m.key === 'orders' ? '全部' : '计入'} {m.rows.length}
          </button>
          {!!m.excluded.length && (
            <button aria-pressed={excluded} onClick={() => choose('excluded')}>
              未计入 {m.excluded.length}
            </button>
          )}
        </nav>
      </header>
      <section key={tab + query}>
        {!rows.length && <p role="status">{query ? '未找到匹配记录' : '当前范围暂无符合条件的记录'}</p>}
        {rows.map((r) => {
          const entry = getOrder(r)
          const alert = alerts.get(r.id)
          const related = m.key === 'archive' ? report.items.filter((o) => o.company === r.label) : []
          return (
            <article key={r.ref + r.label}>
              <div className="tr-line">
                <b>{r.id}</b>
                <span data-flag={excluded ? 'mute' : needsAttention(m, r) ? 'warn' : 'ok'}>{status(r)}</span>
              </div>
              <h3>{r.label}</h3>
              {entry && (
                <>
                  <p>
                    {entry.date}　{entry.zone}　{entry.status}　{entry.manifest}
                  </p>
                  {m.key === 'proof' && (
                    <p>
                      {proofInfo(entry, report.asOf)}　
                      {entry.evidence.proofAt && '首次回传 ' + entry.evidence.proofAt}
                    </p>
                  )}
                  {m.key === 'meter' && !r.ok && (
                    <p>待核对项目含 {entry.evidence.missing?.join('、') || r.result}</p>
                  )}
                  {m.key === 'dispatch' && (
                    <p>
                      {entry.plate || '车辆未登记'}　{entry.destination}
                    </p>
                  )}
                </>
              )}
              {alert && <p>{alert.reason}</p>}
              <div className="tr-actions">
                {alert && <button onClick={() => c.alert(alert)}>查看工单</button>}
                {entry && (
                  <button onClick={() => open(entry)}>
                    订单详情　{entry.id} <Icon name="ChevronRight" size={15} />
                  </button>
                )}
              </div>
              {m.key === 'archive' &&
                (related.length ? (
                  <details>
                    <summary>本期关联订单 · {related.length} 单</summary>
                    {related.map((o) => (
                      <button key={o.id} onClick={() => open(o)}>
                        {o.id}　{o.status}
                        <Icon name="ChevronRight" size={14} />
                      </button>
                    ))}
                  </details>
                ) : (
                  <p>本期无关联订单</p>
                ))}
            </article>
          )
        })}
      </section>
    </dialog>
  )
}
