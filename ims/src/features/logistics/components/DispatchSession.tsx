import { initialTripId } from '../domain/tripState.js'
import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Operations } from '../../supervision/operations'

const views = { plan: '批量调度', detail: '任务详情', vehicles: '车辆视图' } as const
type View = keyof typeof views
export interface DispatchControls {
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
  const [active, setActive] = useState<View>('detail')
  const [checks, setChecks] = useState(new Set<string>())
  const selected = new Set(
    context.data.batches.filter((b) => b.status === '待派车' && checks.has(b.id)).map((b) => b.id),
  )
  const route = context.pageId + '/' + context.transitOnly
  // Keep the same batch after an operation advances it to another phase.
  const [focus, setFocus] = useState(() => ({ route, id: initialTripId(context) }))
  if (focus.route !== route) {
    setFocus({ route, id: initialTripId(context) })
    setActive('detail')
  }
  function switchTo(next: View, list = false) {
    setActive(next)
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(list ? '.dispatch-list' : '.fleet-desk')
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
      document
        .querySelector<HTMLInputElement>('[data-pick="' + CSS.escape(id) + '"]')
        ?.focus({ preventScroll: true })
    })
  }
  return (
    <Session.Provider
      value={{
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
  const { view, switchTo, selected } = useDispatchSession()
  return (
    <div className="dispatch-switch" role="group" aria-label="工作台视图">
      {Object.entries(views).map(([key, label]) => (
        <button key={key} type="button" aria-pressed={view === key} onClick={() => switchTo(key as View)}>
          {label}
          {key === 'plan' && selected.size > 0 && <b>{selected.size}</b>}
        </button>
      ))}
    </div>
  )
}
