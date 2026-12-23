import { memo, useLayoutEffect, useMemo, useReducer, useState } from 'react'
import { landings, pageOrder, type RouteInfo } from '../router/navigation'
import { FeaturePage, PageBoundary } from '../router/FeaturePage'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations } from '../features/supervision/operations'
import { archiveIndex, isGallery } from '../features/registry/archives'
import { ArchiveHeading } from '../features/registry/ArchiveHeading'
import { Navigation } from './Navigation'
import { ShellDialogs } from './ShellDialogs'
import { useWorkspacePanel } from './hooks/useWorkspacePanel'
import { useGlass } from './hooks/useGlass'
import { usePageFlow } from './hooks/usePageFlow'
import DispatchPage from '../features/logistics/pages/DispatchPage'
import { WorkspaceHeader } from './components/WorkspaceHeader'
import { Refresh, ScopeControls } from './components/ScopeControls'

interface Props {
  route: RouteInfo
  state: Snapshot
  current: Account
}

// The header tracks scrolling. Stable section props keep forms, visualisations and pagination mounted.
const BusinessSection = memo(function BusinessSection({
  route,
  state,
  current,
  hidden,
}: Props & { hidden: boolean }) {
  const { page, feature } = route
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const gallery = isGallery(route)
  const archive = gallery ? undefined : archiveIndex.get(page)
  const content = (
    <section className="fleet-desk" tabIndex={-1} aria-label={context.titles[page]}>
      {gallery || page === 'traceability' ? (
        <h1 className="archive-sr">{context.titles[page]}</h1>
      ) : (
        <div className="fleet-desk-heading">
          {archive ? <ArchiveHeading page={page} /> : <h1>{context.titles[page]}</h1>}
          <div className="fleet-actions">
            {feature === 'analysis' && page !== 'balance' ? <ScopeControls context={context} /> : <Refresh />}
          </div>
        </div>
      )}
      <div className="workspace">
        <FeaturePage context={context} />
      </div>
    </section>
  )
  return (
    <div
      className="fleet-shell"
      hidden={hidden}
      data-feature={feature}
      data-page={page}
      style={archive?.style}
    >
      <PageBoundary key={current.account + ':' + current.role}>{content}</PageBoundary>
    </div>
  )
})

export function Workspace({ entry, ...props }: Props & { entry?: URLSearchParams }) {
  if (entry) return <WorkspaceLayout {...props} active={props.route} entry={entry} />
  return <WorkspaceFlow {...props} />
}

function WorkspaceFlow(props: Props) {
  const flow = usePageFlow(props.route)
  useGlass(flow.main)
  return <WorkspaceLayout {...props} active={flow.active} flow={flow} />
}

type LayoutProps = Props & { active: RouteInfo } & (
    | { flow: ReturnType<typeof usePageFlow>; entry?: never }
    | { entry: URLSearchParams; flow?: never }
  )
function WorkspaceLayout({ route, state, current, active, entry, flow }: LayoutProps) {
  const error = useWorkspace((s) => s.error)
  const { panel, open, drawer, setDrawer } = useWorkspacePanel(route)
  const [collapsed, setCollapsed] = useState(false)
  useLayoutEffect(() => setCollapsed(false), [active.section])
  const section = drawer ?? active.section
  const dispatchMenu = landings[section] === 'dispatch'
  const standalone = route.feature === 'registry' || route.page === 'traceability'
  const showRail =
    section >= 0 &&
    landings[section] !== 'registry' &&
    (drawer !== null || (!collapsed && active.page !== 'traceability' && !dispatchMenu))
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(
    () => operations(state, current, active, refresh),
    [state, current, active, revision],
  )
  function navigation(page: string, onView?: (view: string) => void) {
    return (
      showRail && (
        <Navigation
          section={section}
          page={page}
          onView={onView}
          collapse={() => {
            if (drawer !== null) setDrawer(null)
            else {
              setCollapsed(true)
              document.getElementById('module-' + section)?.focus({ preventScroll: true })
            }
          }}
        />
      )
    )
  }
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
      {!dispatchMenu && navigation(active.page)}
      {error && flow && (
        <div className="hint warning flow-warning" role="alert">
          {error} <Refresh />
        </div>
      )}
      {flow ? (
        <main ref={flow.main} inert={drawer !== null} className="workspace-flow">
          {pageOrder.map((page) => (
            <BusinessSection
              key={page}
              route={flow.pages[page]}
              hidden={
                standalone ? page !== route.page : flow.pages[page].feature === 'registry' || page === 'traceability'
              }
              state={state}
              current={current}
            />
          ))}
        </main>
      ) : (
        <div className="dispatch-workspace">
          <PageBoundary key={current.id + ':' + current.role + ':' + route.viewKey}>
            <DispatchPage
              snapshot={state}
              current={current}
              entry={entry}
              inert={drawer !== null}
              showNavigation={() => setDrawer(active.section)}
              renderNavigation={(view: string, pick: (key: string) => void) =>
                dispatchMenu &&
                navigation(view, (key) => {
                  pick(key)
                  setDrawer(null)
                })
              }
            />
          </PageBoundary>
        </div>
      )}
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
