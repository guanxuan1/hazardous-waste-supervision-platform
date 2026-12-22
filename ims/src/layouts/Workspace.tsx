import { memo, useLayoutEffect, useMemo, useReducer, useState } from 'react'
import { landings, pageOrder, type RouteInfo } from '../router/navigation'
import { FeaturePage, PageBoundary } from '../router/FeaturePage'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations } from '../features/supervision/operations'
import { LogisticsMapTools } from '../features/logistics/components/LogisticsMapTools'
import { DispatchSession, DispatchSwitch } from '../features/logistics/components/DispatchSession'
import { archiveIndex, isGallery } from '../features/registry/archives'
import { ArchiveHeading } from '../features/registry/ArchiveHeading'
import { Navigation } from './Navigation'
import { ShellDialogs } from './ShellDialogs'
import { useWorkspacePanel } from './hooks/useWorkspacePanel'
import { useGlass } from './hooks/useGlass'
import { usePageFlow } from './hooks/usePageFlow'
import { WorkspaceHeader } from './components/WorkspaceHeader'
import { Refresh, ScopeControls } from './components/ScopeControls'

interface Props {
  route: RouteInfo
  state: Snapshot
  current: Account
}

// The header tracks scrolling. Stable section props keep forms, visualisations and pagination mounted.
const BusinessSection = memo(function BusinessSection({ route, state, current, hidden }: Props & { hidden: boolean }) {
  const { page, feature } = route
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const dispatch = page === 'dispatch'
  const gallery = isGallery(route)
  const archive = gallery ? undefined : archiveIndex.get(page)
  const content = (
    <section className="fleet-desk" tabIndex={-1} aria-label={context.titles[page]}>
      {gallery ? <h1 className="archive-sr">{context.titles[page]}</h1> : (
        <div className="fleet-desk-heading">
          {dispatch ? <DispatchSwitch /> : archive ? <ArchiveHeading page={page} /> : <h1>{context.titles[page]}</h1>}
          <div className="fleet-actions">
            {feature === 'analysis' && page !== 'balance' ? <ScopeControls context={context} /> : <Refresh />}
          </div>
        </div>
      )}
      {dispatch || page === 'campus' ? (
        <LogisticsMapTools context={context}>
          <FeaturePage context={context} />
        </LogisticsMapTools>
      ) : (
        <div className="workspace">
          <FeaturePage context={context} />
        </div>
      )}
    </section>
  )
  return (
    <div
      className={dispatch ? 'fleet-shell dispatch-shell' : 'fleet-shell'}
      hidden={hidden}
      data-feature={feature}
      data-page={page}
      style={archive?.style}
    >
      <PageBoundary key={current.account + ':' + current.role}>
        {dispatch ? <DispatchSession context={context}>{content}</DispatchSession> : content}
      </PageBoundary>
    </div>
  )
})

export function Workspace({ route, state, current }: Props) {
  const error = useWorkspace((s) => s.error)
  const { panel, open, drawer, setDrawer } = useWorkspacePanel(route)
  const { main, pages, active } = usePageFlow(route)
  const [collapsed, setCollapsed] = useState(false)
  useLayoutEffect(() => setCollapsed(false), [active.section])
  const section = drawer ?? active.section
  const showRail = section >= 0 && landings[section] !== 'registry' && (drawer !== null || !collapsed)
  useGlass(main)
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(
    () => operations(state, current, active, refresh),
    [state, current, active, revision],
  )
  return (
    <>
      <WorkspaceHeader
        context={context}
        current={current}
        open={open}
        drawer={drawer}
        setDrawer={setDrawer}
        collapsed={collapsed}
        expand={() => setCollapsed(false)}
      />
      {showRail && (
        <Navigation
          section={section}
          page={active.page}
          collapse={() => {
            if (drawer !== null) setDrawer(null)
            else {
              setCollapsed(true)
              document.getElementById('module-' + section)?.focus({ preventScroll: true })
            }
          }}
        />
      )}
      {error && (
        <div className="hint warning flow-warning" role="alert">
          {error} <Refresh />
        </div>
      )}
      <main ref={main} inert={drawer !== null} className="workspace-flow">
        {pageOrder.map((page) => (
          <BusinessSection
            key={page}
            route={pages[page]}
            hidden={route.feature === 'registry' ? page !== route.page : pages[page].feature === 'registry'}
            state={state}
            current={current}
          />
        ))}
      </main>
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
