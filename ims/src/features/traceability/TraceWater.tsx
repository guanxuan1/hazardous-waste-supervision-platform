import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { openWaterHub } from '../shared/water/hub'
import { isManifest } from '../shared/water/records.js'
import type { View } from '../supervision/operations'
import { applications, applicationTypes, type Application } from '../workspace/water-tasks'
import './trace-water.css'
import { canVisit } from '../../router/audience'
import { displayName } from '../shared/display'

function label(row: Application) {
  return isManifest(row) ? '收水联单' : applicationTypes[row.kind]
}

// Search the authorised dossiers independently. A manifest and its pickup are
// one record, even when the number shown on the manifest differs from the ID.
function matches(row: Application, type: string, query: string) {
  if (type && !(type === 'manifest' ? isManifest(row) : row.kind === type)) return false
  return [row.id, row.manifestNo, row.reference, row.receipt, row.filingReceipt, row.company,
    row.destination, row.status, label(row), applicationTypes[row.kind]].join(' ').toLowerCase().includes(query)
}

export function TraceWater({ context }: View) {
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const rows = expanded ? applications(context.data.dossiers) : []
  const term = query.trim().toLowerCase()
  const results = rows.filter((r) => matches(r, type, term))

  useEffect(() => {
    if (!expanded) return
    function dismiss(event: Event) {
      if (!host.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [expanded])

  function close() {
    setExpanded(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function open(kind: string, id?: string) {
    if (expanded) close()
    openWaterHub(kind, id)
  }

  return (
    <div className="tg-water" role="group" aria-label="企业废水">
      <span><Icon name="Droplets" size={17} />企业废水</span>
      {canVisit(context.current ?? context.role, 'water/annual') &&
        <button type="button" onClick={() => open('annual')}>申报计划</button>}
      <button type="button" onClick={() => open('manifest')}>联单查询</button>
      <div ref={host} onKeyDown={(event) => {
        if (expanded && event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}>
        <button
          type="button"
          ref={trigger}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          onClick={() => setExpanded(!expanded)}
        >
          查原单 <Icon name="ChevronDown" size={14} />
        </button>
        {expanded && (
          <section id={panelId} className="tg-water-lookup" aria-label="查找废水原单">
            <div className="tg-water-search">
              <input
                autoFocus
                type="search"
                aria-label="搜索废水单据"
                placeholder="单号、企业、中心或回执"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <select aria-label="废水单据类型" value={type} onChange={(event) => setType(event.target.value)}>
                <option value="">全部单据</option>
                <option value="manifest">收水联单</option>
                {Object.entries(applicationTypes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </div>
            <div className="tg-water-summary">
              <span role="status">{results.length ? results.length + ' 条废水单据' :
                rows.length ? '未找到匹配的废水单据' : '当前范围暂无废水单据'}</span>
              {(term || type) && <button type="button" onClick={() => { setQuery(''); setType('') }}>清除筛选</button>}
            </div>
            <div className="tg-water-results">
              {results.map((r) => (
                <button type="button" key={r.id} onClick={() => open(r.kind, r.id)}>
                  <span>
                    <strong>{label(r)} · {r.manifestNo || r.id}</strong>
                    <small>{[displayName(r.company), r.manifestNo && '申请 ' + r.id, displayName(r.destination)].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span>{r.status}</span><Icon name="ChevronRight" size={15} />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
