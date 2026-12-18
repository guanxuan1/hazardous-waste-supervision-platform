import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Panel } from '../../layouts/ShellDialogs'
import { Refresh } from '../../layouts/components/ScopeControls'
import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../supervision/operations'
import { FleetHeader } from './cover/FleetHeader'
import { FleetCover } from './cover/FleetCover'
import { chapters } from './cover/sections'
import { DispatchSession } from './components/DispatchSession'
import './styles/fleet.css'
import './styles/cover.css'
import './styles/desk.css'
import './styles/visual.css'
import './styles/dispatch.css'

type Props = { context: Operations; open: (panel: Panel) => void; children: ReactNode }

export default function FleetWorkspace({ context, open, children }: Props) {
  const { page, pageId } = context
  const chapter = chapters.find((item) => item.id === page)!
  const shell = useRef<HTMLDivElement>(null)
  const desk = useRef<HTMLElement>(null)
  const mounted = useRef(false)
  const move = (toDesk: boolean) => {
    const target = toDesk ? desk.current : shell.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  useLayoutEffect(() => {
    // A record link or an in-progress workflow should lead straight to the controls.
    const target = desk.current!
    const working = mounted.current && target.getBoundingClientRect().top < innerHeight * 0.35
    mounted.current = true
    if (pageId || working) target.scrollIntoView({ behavior: 'instant' })
    else window.scrollTo(0, 0)
  }, [page, pageId])
  useLayoutEffect(() => {
    const node = shell.current!
    const update = () => node.classList.toggle('fleet-scrolled', window.scrollY > 25)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  const dispatch = page === 'dispatch'
  const content = (
    <div className={dispatch ? 'fleet-shell dispatch-shell' : 'fleet-shell'} tabIndex={-1} ref={shell}>
      <FleetHeader context={context} enter={() => move(true)} open={open} />
      <main style={{ '--street-map': 'url(/assets/streets.svg)' } as React.CSSProperties}>
        {!dispatch && <FleetCover context={context} chapter={chapter} enter={() => move(true)} />}
        <section className="fleet-desk" aria-label={chapter.title} tabIndex={-1} ref={desk}>
          {!dispatch && (
            <div className="fleet-desk-heading">
              <div>
                <button className="fleet-return" onClick={() => move(false)} type="button">
                  <Icon name="ArrowUpRight" size={15} />
                  收运调度
                </button>
                <h2>{chapter.title}</h2>
              </div>
              <div className="fleet-actions">
                <button
                  type="button"
                  title={context.role}
                  aria-label="切换演示岗位"
                  onClick={() => open('account')}
                >
                  <Icon name="UserRound" />
                  <span>{context.role}</span>
                </button>
                <Refresh />
              </div>
            </div>
          )}
          {children}
        </section>
      </main>
    </div>
  )
  return dispatch ? (
    <DispatchSession key={context.role} context={context}>
      {content}
    </DispatchSession>
  ) : (
    content
  )
}
