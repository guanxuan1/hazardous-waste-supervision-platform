import { Activity, memo, useLayoutEffect, useMemo, useReducer } from 'react'
import { type RouteInfo } from '../router/navigation'
import { SectionBar } from './components/SectionBar'
import { FeaturePage, PageBoundary } from '../router/FeaturePage'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations } from '../features/supervision/operations'
import { archiveIndex, isGallery } from '../features/registry/archives'
import { ArchiveHeading } from '../features/registry/ArchiveHeading'
import { ShellDialogs } from './ShellDialogs'
import { useWorkspacePanel } from './hooks/useWorkspacePanel'
import { useGlass } from './hooks/useGlass'
import { usePageFlow } from './hooks/usePageFlow'
import DispatchPage from '../features/logistics/pages/DispatchPage'
import { WorkspaceHeader } from './components/WorkspaceHeader'
import { driverHref, DriverManifestViews, DriverNavigation } from './components/DriverNavigation'
import { Refresh } from './components/ScopeControls'

import { WaterHubHost } from '../features/shared/water/WaterHubHost'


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
      {['traceability', 'workbench', 'supervision'].includes(page) ? null : gallery || page === 'platform' ? (
        <h1 className="archive-sr">{context.titles[page]}</h1>
      ) : archive ? (
        <div className="fleet-desk-heading">
          <ArchiveHeading page={page} />
          <div className="fleet-actions"><Refresh /></div>
        </div>
      ) : (
        <SectionBar context={context} />
      )}
      {current.role === '驾驶员' && <DriverManifestViews context={context} />}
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
  if (props.current.role === '驾驶员' && location.hostname === 'driver.localhost') {
    const { page, pageId, traceList } = props.route
    if (page === 'traceability' && !traceList) return <DriverTrace {...props} />
    // Old driver bookmarks and the graph's list button belong to the mobile tabs.
    if (traceList || page === 'workbench' || page === 'messages' ||
        (page === 'water' && ['pickup', 'manifest'].includes(pageId))) {
      const path = traceList ? 'water/manifest' : page === 'water' ? 'water/' + pageId : page
      return <DriverRedirect path={path} />
    }
  }
  if (entry) return <WorkspaceLayout {...props} entry={entry} />
  return <WorkspaceFlow key={props.current.id + ':' + props.current.role} {...props} />
}

function DriverRedirect({ path }: { path: string }) {
  useLayoutEffect(() => { location.replace(driverHref(path)) }, [path])
  return null
}

// Reuse the authorised graph and its controls without mounting the desktop workspace.
function DriverTrace({ state, current, route }: Props) {
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const error = useWorkspace(s => s.error)
  return (
    <div className="driver-trace">
      <title>联单溯源 · D-1 收运司机端</title>
      <DriverManifestViews context={context} />
      <main className="fleet-desk" tabIndex={-1}>
        {error && <div className="hint warning" role="alert">{error} <Refresh /></div>}
        <FeaturePage context={context} />
      </main>
      <DriverNavigation context={context} />
    </div>
  )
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
  const { panel, open } = useWorkspacePanel(route)
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  return (
    <>
      <WorkspaceHeader
        context={context}
        current={current}
        open={open}
      />
      {error && flow && (
        <div className="hint warning flow-warning" role="alert">
          {error} <Refresh />
        </div>
      )}
      {flow ? (
        <main ref={flow.main} className="workspace-flow">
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
            />
          </PageBoundary>
        </div>
      )}
      {current.role === '驾驶员' && <DriverNavigation context={context} />}
      <WaterHubHost key={current.id + ':' + current.role + ':' + route.page} context={context} login={() => open('account')} />
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
