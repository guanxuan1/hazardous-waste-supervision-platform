import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../../features/supervision/operations'
import type { Account } from '../../features/supervision/api/supervision.api'
import type { Panel } from '../ShellDialogs'
import { landings, menus, titles } from '../../router/navigation'

export function WorkspaceHeader({
  context,
  current,
  open,
  drawer,
  toggleDrawer,
}: {
  context: Operations
  current: Account
  drawer: boolean
  toggleDrawer: () => void
  open: (panel: Panel) => void
}) {
  const { page, data } = context
  const section = context.section
  const portal = section < 0 ? '/' : '/#modules/' + landings[section]
  const count = data.alerts.filter((a) => a.status !== '已办结').length
  return (
    <>
      <header className="top">
        <div className="mobileOnly">
          <button
            id="drawer-trigger"
            className="ib"
            aria-label={drawer ? '关闭导航' : '展开导航'}
            aria-expanded={drawer}
            aria-controls="rail"
            onClick={toggleDrawer}
          >
            <Icon name="Menu" size={20} />
          </button>
        </div>
        <a className="brand" aria-label="危废监管平台，返回门户首页" href={portal}>
          <img width={41} alt="" src="/assets/logo.svg" />
          <div>
            危废监管平台<small>WASTE SUPERVISION</small>
          </div>
        </a>
        <nav aria-label="当前位置">
          <a href={portal}>门户首页</a>
          {section >= 0 && (
            <>
              <Icon name="ChevronRight" size={15} />
              <a href={'#' + landings[section]}>{menus[section][0]}</a>
            </>
          )}
          <Icon name="ChevronRight" size={15} />
          <span aria-current="page">{titles[page]}</span>
        </nav>
        <div className="topTools flex">
          {data.companies.some((c) => c.scenario === 'dongguan') && (
            <a className="dg-launch" href="#cockpit/screen" title="东莞调度大屏">
              <Icon name="Maximize" size={16} />
              调度大屏
            </a>
          )}
          <small className="identity-scope" title={current.company || '登录后查看有权限的业务数据'}>
            {current.account ? current.role : '演示数据'}
          </small>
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
            className={current.account ? 'actor' : 'actor visitor'}
            title={current.name}
            aria-label={current.account ? current.name + '，个人中心' : '登录'}
            aria-haspopup="dialog"
            onClick={() => open('account')}
          >
            <i>
              <Icon name="UserRound" />
            </i>
            <span>{current.account ? current.name : '登录'}</span>
            <Icon name="ChevronDown" size={15} />
          </button>
        </div>
      </header>
      <div className="backdrop" onClick={toggleDrawer} />
    </>
  )
}
