import { lazy, Suspense, type CSSProperties, useMemo, useReducer } from 'react'
import type { RouteInfo } from '../router/navigation'
import { FeaturePage, PageBoundary } from '../router/FeaturePage'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations } from '../features/supervision/operations'
import { Navigation } from './Navigation'
import { ShellDialogs } from './ShellDialogs'
import { useWorkspacePanel } from './hooks/useWorkspacePanel'
import { WorkspaceHeader } from './components/WorkspaceHeader'
import { PageHeading } from './components/PageHeading'
import { Refresh } from './components/ScopeControls'

const FleetWorkspace = lazy(() => import('../features/logistics/FleetWorkspace'))

export function Workspace({
  route,
  state,
  current,
}: {
  route: RouteInfo
  state: Snapshot
  current: Account
}) {
  const { page, banner } = route
  const bannerStyle: CSSProperties & { '--photo': string; '--street-map': string } = {
    '--photo': 'url(/assets/' + banner + '.png)',
    '--street-map': 'url(/assets/streets.svg)',
  }
  const error = useWorkspace((s) => s.error)
  const { panel, open } = useWorkspacePanel(route)
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const content = (
    <div className="workspace arrive" key={page}>
      {error && (
        <div className="hint warning mb-3" role="alert">
          {error} <Refresh />
        </div>
      )}
      <FeaturePage context={context} />
    </div>
  )
  return (
    <>
      {route.feature === 'logistics' ? (
        <PageBoundary key={route.feature}>
          <Suspense
            fallback={
              <div className="startup" role="status">
                正在加载收运调度…
              </div>
            }
          >
            <FleetWorkspace context={context} open={open}>
              {content}
            </FleetWorkspace>
          </Suspense>
        </PageBoundary>
      ) : (
        <>
          <WorkspaceHeader context={context} current={current} open={open} />
          <Navigation route={route} help={() => open('help')} />
          <main style={bannerStyle}>
            <PageHeading context={context} />
            {content}
          </main>
        </>
      )}
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
