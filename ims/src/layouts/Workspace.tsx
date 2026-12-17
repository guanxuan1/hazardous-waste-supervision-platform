import { type CSSProperties, useMemo, useReducer } from 'react'
import type { RouteInfo } from '../router/navigation'
import { FeaturePage } from '../router/FeaturePage'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations } from '../features/supervision/operations'
import { Navigation } from './Navigation'
import { ShellDialogs } from './ShellDialogs'
import { useWorkspacePanel } from './hooks/useWorkspacePanel'
import { WorkspaceHeader } from './components/WorkspaceHeader'
import { PageHeading } from './components/PageHeading'
import { Refresh } from './components/ScopeControls'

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
  return (
    <>
      <WorkspaceHeader context={context} current={current} open={open} />
      <Navigation route={route} help={() => open('help')} />
      <main style={bannerStyle}>
        <PageHeading context={context} />
        <div className="workspace arrive" key={page}>
          {error && (
            <div className="hint warning mb-3" role="alert">
              {error} <Refresh />
            </div>
          )}
          <FeaturePage context={context} />
        </div>
      </main>
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
