import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { Refresh, ScopeControls } from '../../../layouts/components/ScopeControls'
import type { View } from '../../supervision/operations'
import menu from '../menu.json'
import '../styles/panorama.css'
import { canVisit } from '../../../router/audience'

export function AnalysisHeader({ context }: View) {
  const topics = useRef<HTMLDetailsElement>(null)
  const overview = context.page === 'analysis'
  const trial = overview && context.pageId === 'trial'
  const [full, setFull] = useState(false)
  useEffect(() => {
    const el = topics.current!
    function close(event: Event) {
      if (!el.contains(event.target as Node)) el.open = false
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && el.open) {
        el.open = false
        el.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    el.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
      el.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    if (!overview) return
    const sync = () => setFull(document.fullscreenElement === document.documentElement)
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [overview])
  async function fullscreen() {
    try {
      if (full) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      context.toast('请使用浏览器全屏功能')
    }
  }
  return (
    <div className="op-head">
      <h1>
        <svg
          viewBox="0 0 40 40"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          {[10, 16, 22, 28].map((y) => (
            <path key={y} d={`M2 ${y + 2} q7 -9 17 -2 t18 -3`} />
          ))}
        </svg>
        {trial ? '试运营分析' : context.titles[context.page]}
        {overview && !context.current?.account && <small>演示数据</small>}
      </h1>
      <nav aria-label="运营分析视图">
        {overview && canVisit(context.current ?? context.role, 'analysis/trial') && (
          <a className="trial-link" href={trial ? '#analysis' : '#analysis/trial'}>
            <Icon name={trial ? 'ChartPie' : 'Activity'} size={16} />
            {trial ? '运营总览' : '试运营分析'}
          </a>
        )}
        {!overview && canVisit(context.current ?? context.role, 'analysis') && <a href="#analysis">返回总览</a>}
        <details ref={topics}>
          <summary>
            专题分析 <Icon name="ChevronDown" size={15} />
          </summary>
          <div>
            {menu.pages.slice(1).filter(p => canVisit(context.current ?? context.role, p.id)).map((p) => (
              <a
                key={p.id}
                href={'#' + p.id}
                aria-current={p.id === context.page ? 'page' : undefined}
                onClick={() => {
                  topics.current!.open = false
                }}
              >
                {p.title}
                <Icon name="ArrowUpRight" size={15} />
              </a>
            ))}
          </div>
        </details>
      </nav>
      <div className="fleet-actions">
        {context.page === 'balance' ? <Refresh /> : <ScopeControls context={context} />}
        {overview && document.fullscreenEnabled && (
          <button
            className="op-full"
            onClick={fullscreen}
            title={full ? '退出全屏' : '全屏展示'}
            aria-label={full ? '退出全屏' : '全屏展示'}
          >
            <Icon name={full ? 'X' : 'Maximize'} />
          </button>
        )}
      </div>
    </div>
  )
}
