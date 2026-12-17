import { lazy, Suspense, useState, type CSSProperties, useLayoutEffect, useMemo, useReducer } from 'react'
import { Icon } from '../components/icons/Icon'
import { menus, titles, type RouteInfo } from '../router/navigation'
import { useWorkspace } from '../features/supervision/stores/workspace'
import type { Snapshot, Account } from '../features/supervision/api/supervision.api'
import { operations, type Operations } from '../features/supervision/operations'
import { BusinessPage } from '../features/supervision/BusinessPage'
import { close } from '../components/operations/ui.js'
import { Navigation } from './Navigation'
import { ShellDialogs, type Panel } from './ShellDialogs'

const AnalysisPage = lazy(() => import('../features/analysis/AnalysisPage'))
const DashboardPage = lazy(() => import('../features/analysis/DashboardPage'))

function Refresh() {
  const { loading, pending, load } = useWorkspace()
  return (
    <button className="btn lime" onClick={load} disabled={loading || pending}>
      <Icon name="RefreshCw" size={16} />
      {loading ? '更新中' : '刷新'}
    </button>
  )
}
function ScopeControls({ context: c }: { context: Operations }) {
  const { scope, filter } = useWorkspace()
  const zones = [...new Set(c.data.companies.map((item) => item.zone))]
  return (
    <div className="scope flex">
      <label>
        <Icon name="MapPin" size={16} />
        <select
          aria-label="筛选辖区"
          name="zone"
          value={scope.zone}
          onChange={(e) => filter({ zone: e.currentTarget.value })}
        >
          <option value="">全部辖区</option>
          {zones.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>
      {c.page !== 'home' && (
        <label>
          <select
            name="span"
            value={scope.span}
            aria-label="统计周期"
            onChange={(e) => filter({ span: Number(e.currentTarget.value) })}
          >
            {[1, 7, 14, 30].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '单日' : '近 ' + n + ' 日'}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <input
          type="date"
          name="date"
          value={scope.date}
          aria-label="统计截止日"
          min="2026-01-01"
          max={c.today}
          required
          onChange={(e) => {
            if (e.currentTarget.reportValidity()) filter({ date: e.currentTarget.value })
          }}
        />
      </label>
      <Refresh />
    </div>
  )
}
function Notices({ today }: { today: string }) {
  return (
    <div className="panel stack">
      <h2>运行公告</h2>
      <p>当前为本地演示环境，样本业务日为 {today}，办理时间以事件记录为准。</p>
      <div className="bar">
        <p>异常工单须检查交接及签收原始记录，填写处理依据后再归档。</p>
        <a className="btn ghost" href="#review">
          查看核查工单
        </a>
      </div>
      <div className="bar">
        <p>可维护产废点液位读数并调整预警阈值，查看超限提醒。</p>
        <a className="btn ghost" href="#monitor">
          查看产废监测
        </a>
      </div>
    </div>
  )
}
const links = [
  ['home', '监管工作台'],
  ['cockpit', '综合驾驶舱'],
  ['notices', '系统公告'],
]

export function Workspace({
  route,
  state,
  current,
}: {
  route: RouteInfo
  state: Snapshot
  current: Account
}) {
  const { page, section, banner } = route
  const bannerStyle: CSSProperties & { '--photo': string; '--street-map': string } = {
    '--photo': 'url(/assets/' + banner + '.png)',
    '--street-map': 'url(/assets/streets.svg)',
  }
  const { updated, error } = useWorkspace()
  const [panel, open] = useState<Panel | null>(null)
  const [revision, refresh] = useReducer((x: number) => x + 1, 0)
  const context = useMemo(() => operations(state, current, route, refresh), [state, current, route, revision])
  const count = state.data.alerts.filter((a) => a.status !== '已办结').length
  const topLink = ['cockpit', 'notices'].includes(page) ? page : 'home'
  useLayoutEffect(() => {
    document.title = titles[page] + ' · 危废监管平台'
    const dismiss = () => {
      close()
      open(null)
      document.body.classList.remove('drawerOpen')
    }
    dismiss()
    window.scrollTo(0, 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') document.body.classList.remove('drawerOpen')
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        !(e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]'))
      ) {
        e.preventDefault()
        open('search')
      }
    }
    const onLink = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('a[href^="#"]')) dismiss()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onLink)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onLink)
    }
  }, [route])
  const drawer = () => document.body.classList.toggle('drawerOpen')
  return (
    <>
      <header className="top">
        <div className="mobileOnly">
          <button className="ib" aria-label="展开导航" onClick={drawer}>
            <Icon name="Menu" size={20} />
          </button>
        </div>
        <a className="brand" href="/">
          <img width={41} alt="" src="/assets/logo.svg" />
          <div>
            危废监管平台<small>WASTE SUPERVISION</small>
          </div>
        </a>
        <nav>
          <a href="/">门户首页</a>
          {links.map(([key, label]) => (
            <a href={'#' + key} className={key === topLink ? 'on' : ''} key={key}>
              {label}
            </a>
          ))}
        </nav>
        <div className="topTools flex">
          <button className="searcher" aria-label="全局搜索" onClick={() => open('search')}>
            <Icon name="Search" size={17} />
            <span>搜索企业、批次或联单</span>
            <kbd>/</kbd>
          </button>
          <a href="#alerts" className="bell" aria-label={'风险预警 ' + count + ' 条'}>
            <Icon name="Bell" size={21} />
            {count > 0 && <i />}
          </a>
          <button
            className="actor"
            title={current.name}
            aria-label="切换演示岗位"
            onClick={() => open('account')}
          >
            <i>
              <Icon name="UserRound" />
            </i>
            <span>{current.role}</span>
            <Icon name="ChevronDown" size={15} />
          </button>
        </div>
      </header>
      <div className="backdrop" onClick={drawer} />
      <Navigation route={route} help={() => open('help')} />
      <main style={bannerStyle}>
        <div className="heroBar">
          <div>
            <h1>{titles[page]}</h1>
            <div className="caption">
              {page === 'home' ? (
                <>
                  <i />
                  演示数据　{updated} 更新
                </>
              ) : (
                <>
                  <a href="#home">工作台</a>
                  <Icon name="ChevronRight" size={13} />
                  {menus[section]?.[0] || '平台消息'}
                  <Icon name="ChevronRight" size={13} />
                  {titles[page]}
                </>
              )}
            </div>
          </div>
          {page === 'home' || section === 5 ? <ScopeControls context={context} /> : <Refresh />}
        </div>
        <div className="workspace arrive" key={page}>
          {error && (
            <div className="hint warning mb-3" role="alert">
              {error} <Refresh />
            </div>
          )}
          <Suspense
            fallback={
              <div className="panel muted" role="status">
                正在读取页面…
              </div>
            }
          >
            {page === 'home' ? (
              <DashboardPage context={context} />
            ) : page === 'notices' ? (
              <Notices today={state.today} />
            ) : section === 5 ? (
              <AnalysisPage context={context} />
            ) : (
              <BusinessPage context={context} />
            )}
          </Suspense>
        </div>
      </main>
      {panel && <ShellDialogs panel={panel} context={context} close={() => open(null)} />}
    </>
  )
}
