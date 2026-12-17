import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Panel } from '../../layouts/ShellDialogs'
import { Refresh } from '../../layouts/components/ScopeControls'
import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../supervision/operations'
import { FleetHeader } from './cover/FleetHeader'
import { FleetCover } from './cover/FleetCover'
import { chapters } from './cover/sections'
import './styles/fleet.css'
import './styles/cover.css'
import './styles/desk.css'
import './styles/visual.css'

type Props = { context: Operations; open: (panel: Panel) => void; children: ReactNode }

export default function FleetWorkspace({ context, open, children }: Props) {
  const { page, pageId } = context
  const chapter = chapters.find((item) => item.id === page)!
  const hasRoutes = ['dispatch', 'routes', 'tracking'].includes(page)
  const showTrips = () => {
    const target = desk.current?.querySelector<HTMLElement>('.gridcard')
    if (target) {
      target.tabIndex = -1
      target.focus({ preventScroll: true })
      target.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
  }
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
  return (
    <div className="fleet-shell" tabIndex={-1} ref={shell}>
      <FleetHeader context={context} enter={() => move(true)} open={open} />
      <main style={{ '--street-map': 'url(/assets/streets.svg)' } as React.CSSProperties}>
        <FleetCover context={context} chapter={chapter} enter={() => move(true)} />
        <section className="fleet-desk" aria-label={chapter.title} tabIndex={-1} ref={desk}>
          <div className="fleet-desk-heading">
            <div>
              <button className="fleet-return" onClick={() => move(false)} type="button">
                <Icon name="ArrowUpRight" size={15} />
                收运调度
              </button>
              <h2>{chapter.title}</h2>
            </div>
            <div className="fleet-actions">
              {hasRoutes &&
                context.data.batches.some((b) =>
                  page === 'tracking'
                    ? ['在途', '已签收', '已处置'].includes(b.status)
                    : ['待派车', '已派车', '在途'].includes(b.status),
                ) && (
                  <button type="button" className="trip-jump" onClick={showTrips}>
                    任务视图
                    <Icon name="ChevronDown" size={16} />
                  </button>
                )}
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
          {children}
        </section>
      </main>
    </div>
  )
}
