import { Activity, memo, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { landings, menus, type RouteInfo } from '../router/navigation'
import { Icon } from '../components/icons/Icon'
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
  openMenu,
}: Props & { hidden: boolean; openMenu?: () => void }) {
  const { page, feature } = route
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const gallery = isGallery(route)
  const archive = gallery ? undefined : archiveIndex.get(page)
  const content = (
    <section className="fleet-desk" tabIndex={-1} aria-label={context.titles[page]}>
      {feature === 'analysis' ? (
        <AnalysisHeader context={context} />
      ) : gallery || page === 'traceability' || page === 'platform' ? (
        <h1 className="archive-sr">{context.titles[page]}</h1>
      ) : (
        <div className="fleet-desk-heading">
          {archive ? <ArchiveHeading page={page} /> : <h1>{context.titles[page]}</h1>}
          <div className="fleet-actions">
            {openMenu && (
              <button
                type="button"
                className="ib page-menu"
                aria-label={'打开' + menus[route.section][0] + '菜单'}
                onClick={openMenu}
              >
                <Icon name="PanelLeftOpen" size={18} />
              </button>
            )}
            <Refresh />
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
  const [collapsed, setCollapsed] = useState(false)
  const menuFocus = useRef<'page' | 'rail' | null>(null)
  useLayoutEffect(() => setCollapsed(false), [route.section])
  useLayoutEffect(() => {
    if (drawer !== null || !menuFocus.current) return
    const target =
      menuFocus.current === 'rail' ? '#rail [aria-current]' : '.fleet-shell:not([hidden]) .page-menu'
    document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
    menuFocus.current = null
  }, [drawer, collapsed])
  const section = drawer ?? route.section
  const dispatchMenu = landings[section] === 'dispatch'
  const platformHome = route.page === 'platform'
  const showRail =
    section >= 0 &&
    !['registry', 'analysis'].includes(landings[section]) &&
    (drawer !== null || (!collapsed && route.page !== 'traceability' && !dispatchMenu && !platformHome))
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  // These pages have a secondary menu but no top-level drawer trigger.
  const pageMenu =
    route.feature === 'disposal' || (route.feature === 'traceability' && route.page !== 'traceability')
  function openPageMenu() {
    const mobile = matchMedia('(max-width: 960px)').matches
    menuFocus.current = mobile ? 'page' : 'rail'
    if (mobile) setDrawer(route.section)
    else setCollapsed(false)
  }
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
              if (pageMenu) menuFocus.current = 'page'
              else document.getElementById('module-' + section)?.focus({ preventScroll: true })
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
      {!dispatchMenu && navigation(route.page)}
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
              openMenu={view.page === route.page && pageMenu ? openPageMenu : undefined}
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
