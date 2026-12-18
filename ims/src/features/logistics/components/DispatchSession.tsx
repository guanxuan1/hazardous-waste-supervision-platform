import { initialTripId } from '../domain/tripState.js'
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Operations } from '../../supervision/operations'

const views = { plan: '批量调度', detail: '任务详情', vehicles: '车辆视图' } as const
type View = keyof typeof views
export interface DispatchControls {
  switchRef: RefObject<HTMLDivElement | null>
  view: View
  focusId: string
  selected: Set<string>
  switchTo: (next: View, list?: boolean) => void
  toggle: (id: string) => void
  clear: () => void
}

const Session = createContext<DispatchControls | null>(null)
export function useDispatchSession() {
  const value = useContext(Session)
  if (!value) throw Error('未打开收运工作台')
  return value
}

export function DispatchSession({ context, children }: { context: Operations; children: ReactNode }) {
  const switchRef = useRef<HTMLDivElement>(null)
  const preview = context.pageId === 'optimize'
  const pending = () => new Set(context.data.batches.filter((b) => b.status === '待派车').map((b) => b.id))
  const [active, setActive] = useState<View>(preview ? 'plan' : 'detail')
  const [checks, setChecks] = useState(() => (preview ? pending() : new Set<string>()))
  const selected = new Set(
    context.data.batches.filter((b) => b.status === '待派车' && checks.has(b.id)).map((b) => b.id),
  )
  const route = context.pageId + '/' + context.transitOnly
  // Keep the same batch after an operation advances it to another phase.
  const [focus, setFocus] = useState(() => ({ route, id: initialTripId(context) }))
  if (focus.route !== route) {
    setFocus({ route, id: initialTripId(context) })
    if (preview) setChecks(pending())
    setActive(preview ? 'plan' : 'detail')
  }
  function switchTo(next: View, list = false) {
    setActive(next)
    requestAnimationFrame(() => {
      const desk = switchRef.current?.closest<HTMLElement>('.fleet-desk')
      const target = list ? desk?.querySelector<HTMLElement>('.dispatch-list') : desk
      if (list && active === 'plan' && !selected.size) {
        const stage = target?.querySelector<HTMLSelectElement>('[data-filter="phase"]')
        if (stage) {
          stage.value = '待派车'
          stage.dispatchEvent(new Event('change'))
        }
      }
      target?.scrollIntoView({ behavior: 'instant' })
      target?.focus({ preventScroll: true })
    })
  }
  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChecks(next)
    requestAnimationFrame(() => {
      switchRef.current
        ?.closest('.fleet-desk')
        ?.querySelector<HTMLInputElement>('[data-pick="' + CSS.escape(id) + '"]')
        ?.focus({ preventScroll: true })
    })
  }
  return (
    <Session.Provider
      value={{
        switchRef,
        view: active,
        focusId: focus.id,
        selected,
        switchTo,
        toggle,
        clear: () => setChecks(new Set()),
      }}
    >
      {children}
    </Session.Provider>
  )
}

export function DispatchSwitch() {
  const { view, switchTo, selected, switchRef } = useDispatchSession()
  return (
    <div ref={switchRef} className="dispatch-switch" role="group" aria-label="工作台视图">
      {Object.entries(views).map(([key, label]) => (
        <button key={key} type="button" aria-pressed={view === key} onClick={() => switchTo(key as View)}>
          {label}
          {key === 'plan' && selected.size > 0 && <b>{selected.size}</b>}
        </button>
      ))}
    </div>
  )
}
