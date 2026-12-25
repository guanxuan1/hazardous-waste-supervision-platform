import { Activity, memo, useMemo, useReducer } from 'react'
import { type RouteInfo } from '../router/navigation'
import { SectionBar } from './components/SectionBar'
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
import { Refresh } from './components/ScopeControls'
import { AnalysisHeader } from '../features/analysis/components/AnalysisHeader'
import { WaterHubHost } from '../features/shared/water/WaterHubHost'
import { TraceToolbar } from '../features/traceability/TraceToolbar'

interface Props {
  route: RouteInfo
  state: Snapshot
  current: Account
}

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
      {feature === 'analysis' ? (
        <AnalysisHeader context={context} />
      ) : gallery || feature === 'traceability' || page === 'platform' ? (
        <h1 className="archive-sr">{context.titles[page]}</h1>
      ) : archive ? (
        <div className="fleet-desk-heading">
          <ArchiveHeading page={page} />
          <div className="fleet-actions"><Refresh /></div>
        </div>
      ) : (
        <SectionBar context={context} />
      )}
      <div className="workspace">
        {feature === 'traceability' && page !== 'traceability' ? (
          <div className="tg-root tg-list">
            <TraceToolbar context={context} />
            <div className="tg-table">
              <FeaturePage context={context} />
            </div>
          </div>
        ) : (
          <FeaturePage context={context} />
        )}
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
      <PageBoundary key={current.account + ':' + current.role}>
        {feature === 'analysis' || page === 'platform' ? (
          <Activity mode={hidden ? 'hidden' : 'visible'}>{content}</Activity>
        ) : (
          content
        )}
      </PageBoundary>
    </div>
  )
})

export function Workspace({ entry, ...props }: Props & { entry?: URLSearchParams }) {
  if (entry) return <WorkspaceLayout {...props} entry={entry} />
  return <WorkspaceFlow key={props.current.id + ':' + props.current.role} {...props} />
}

function WorkspaceFlow(props: Props) {
  const flow = usePageFlow(props.route)
  useGlass(flow.main, props.route.page)
  return <WorkspaceLayout {...props} flow={flow} />
}

type LayoutProps = Props &
  ({ flow: ReturnType<typeof usePageFlow>; entry?: never } | { entry: URLSearchParams; flow?: never })
function WorkspaceLayout({ route, state, current, entry, flow }: LayoutProps) {
  const error = useWorkspace((s) => s.error)
  const { panel, open, drawer, setDrawer } = useWorkspacePanel(route)
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  return (
    <>
      <WorkspaceHeader
        context={context}
        current={current}
        open={open}
        drawer={drawer}
        setDrawer={setDrawer}
      />
      {error && flow && (
        <div className="hint warning flow-warning" role="alert">
          {error} <Refresh />
        </div>
      )}
      {flow ? (
        <main ref={flow.main} inert={drawer !== null} className="workspace-flow">
          {flow.pages.map((view) => (
            <BusinessSection
              key={view.page}
              route={view}
              hidden={view.page !== route.page}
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
              showNavigation={() => setDrawer(route.section)}
              renderNavigation={(view: string, pick: (key: string) => void) => drawer !== null && (
                <Navigation current={current} page={view} collapse={() => setDrawer(null)}
                  onView={key => { pick(key); setDrawer(null) }} />
              )}
            />
          </PageBoundary>
        </div>
      )}
      <WaterHubHost key={current.id + ':' + current.role + ':' + route.page} context={context} login={() => open('account')} />
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
