import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../components/icons/Icon'
import { Refresh } from '../../layouts/components/ScopeControls'
import { weight } from './trace-stages'
import { matches, type WaterTrace } from './water-trace'
import './trace-graph.css'

type Selection = {
  rows: WaterTrace[]
  selected?: string
  choose: (id: string) => void
  toggle: () => void
}

function OrderPicker({ rows, selected, choose, toggle, dismiss }: Selection & { dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [term, setTerm] = useState('')
  const visible = rows.filter(row => matches(row, term.trim()))
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    const close = () => node.close()
    window.addEventListener('hashchange', close)
    return () => {
      window.removeEventListener('hashchange', close)
      node.close()
    }
  }, [])

  return (
    <dialog ref={dialog} className="tg-pick" aria-label="选择联单"
      onClose={e => { if (!e.currentTarget.open) dismiss() }}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div className="tg-pick-content">
        <header>
          <strong>选择联单</strong>
          <span aria-live="polite">{visible.length} 单</span>
          <button aria-label="关闭选单" onClick={() => dialog.current?.close()}><Icon name="X" /></button>
        </header>
        <label className="tg-search">
          <Icon name="Search" size={17} />
          <input type="search" aria-label="在当前结果中搜索联单" placeholder="在当前结果中搜索编号、企业或车牌"
            value={term} onChange={e => setTerm(e.target.value)} />
        </label>
        <div className="tg-pick-results">
          {visible.length === 0 && <p>暂无匹配的联单</p>}
          {visible.map(row => (
            <button key={row.id} aria-current={selected === row.id}
              onClick={() => { choose(row.id); dialog.current?.close() }}>
              <span>
                <b>{row.manifest || row.id}</b> · {row.status}
                <small>{row.company} · {row.waste} · 申请 {weight(row.amount)}</small>
              </span>
              <Icon name={selected === row.id ? 'CircleCheck' : 'ChevronRight'} />
            </button>
          ))}
        </div>
        <button onClick={() => { dismiss(); toggle() }}>
          <Icon name="ClipboardList" size={16} />查看联单列表
        </button>
      </div>
    </dialog>
  )
}

type Props = Selection & {
  children: ReactNode
  list: boolean
  globe: boolean
  setGlobe: (globe: boolean) => void
  connections: boolean
  toggleConnections: () => void
}

export function TraceToolbar({ children, list, globe, setGlobe, connections, toggleConnections, ...selection }: Props) {
  const [picking, setPicking] = useState(false)
  const { rows, selected, toggle } = selection
  return (
    <div className="tg-tools">
      <h1 className="tg-title">
        {list ? '联单列表' : '溯源球'}
        {!list && <span className="tg-counter">{rows.length} 单</span>}
      </h1>
      {children}
      <div className="tg-actions">
        {!list && selected ? (
          <>
            <div className="tg-mode" role="group" aria-label="图谱视图">
              <button aria-pressed={globe} onClick={() => setGlobe(true)}>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <circle cx="10" cy="10" r="8" />
                  <ellipse cx="10" cy="10" rx="3.6" ry="8" />
                  <path d="M2 10h16" />
                </svg>
                球形
              </button>
              <button aria-pressed={!globe} onClick={() => setGlobe(false)}>
                <Icon name="Layers" size={16} />平面
              </button>
            </div>
            <button onClick={() => setPicking(true)} aria-haspopup="dialog">
              <Icon name="ClipboardList" size={16} />选联单
            </button>
          </>
        ) : (
          <button onClick={toggle}>
            <Icon name={list ? 'ScanLine' : 'ClipboardList'} size={16} />
            {list ? '溯源球' : '联单列表'}
          </button>
        )}
        {list ? <Refresh /> : (
          <details className="tg-settings"
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.currentTarget.open = false
                e.currentTarget.querySelector('summary')?.focus()
              }
            }}>
            <summary title="图谱设置" aria-label="图谱设置"><Icon name="Settings" /></summary>
            <div>
              {rows.length > 1 && (
                <button className="tg-shared" aria-pressed={connections} onClick={toggleConnections}
                  title="切换同一产废企业和同一接收单位的连线">关联连线</button>
              )}
              <Refresh />
            </div>
          </details>
        )}
      </div>
      {picking && <OrderPicker {...selection} dismiss={() => setPicking(false)} />}
    </div>
  )
}
