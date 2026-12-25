import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../components/icons/Icon'
import type { View } from '../supervision/operations'
import { canVisit } from '../../router/audience'
import { findTrace } from './trace-model.js'
import menu from './menu.json'
import './trace-graph.css'

const entries = [menu.pages[0], { id: 'traceability/water', title: '废水批次' }, ...menu.pages.slice(1)]

export function TraceToolbar({
  context: c,
  children,
  water,
  list,
  toggle,
}: View & { children?: ReactNode; water?: boolean; list?: boolean; toggle?: () => void }) {
  const [expanded, expand] = useState(false)
  const picker = useRef<HTMLDivElement>(null)
  const current = water ? 'traceability/water' : c.page
  const toList = c.page === 'traceability' && !list
  useEffect(() => {
    if (!expanded) return
    const close = () => expand(false)
    const outside = (e: Event) => {
      if (!picker.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('hashchange', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('hashchange', close)
    }
  }, [expanded])
  return (
    <div className="tg-tools">
      <div
        className="tg-picker"
        ref={picker}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && expanded) {
            expand(false)
            picker.current?.querySelector('button')?.focus()
          }
        }}
      >
        <button
          className="tg-title"
          aria-expanded={expanded}
          title="切换源头溯源业务"
          onClick={() => expand(!expanded)}
        >
          <Icon name="ScanLine" size={24} />
          {list ? '批次列表' : water ? '废水批次' : c.titles[c.page]}
          <Icon name="ChevronDown" size={15} />
        </button>
        {expanded && (
          <nav aria-label="源头溯源" onClick={() => expand(false)}>
            {entries.filter(({ id }) => canVisit(c.current ?? c.role, id)).map(({ id, title }) => (
              <a key={id} href={'#' + id} aria-current={current === id ? 'page' : undefined}>
                {title}
              </a>
            ))}
          </nav>
        )}
      </div>
      {children}
      <div className="tg-actions">
        <button onClick={() => findTrace(c)}>凭编号反查</button>
        <button title="刷新" aria-label="刷新" onClick={() => void c.reload()}>
          <Icon name="RefreshCw" size={16} />
        </button>
        <button onClick={toggle ?? (() => c.go('traceability'))}>
          <Icon name={toList ? 'ClipboardList' : 'ScanLine'} size={16} />
          {toList ? '批次列表' : '溯源图谱'}
        </button>
      </div>
    </div>
  )
}
