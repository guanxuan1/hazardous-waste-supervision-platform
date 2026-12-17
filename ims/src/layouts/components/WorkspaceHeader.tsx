import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../../features/supervision/operations'
import type { Account } from '../../features/supervision/api/supervision.api'
import type { Panel } from '../ShellDialogs'
import { titles } from '../../router/navigation'

export function WorkspaceHeader({
  context,
  current,
  open,
}: {
  context: Operations
  current: Account
  open: (panel: Panel) => void
}) {
  const { page, data } = context
  const links = ['home', 'cockpit', 'notices']
  const count = data.alerts.filter((a) => a.status !== '已办结').length
  const topLink = ['cockpit', 'notices'].includes(page) ? page : 'home'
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
          {links.map((key) => (
            <a href={'#' + key} className={key === topLink ? 'on' : ''} key={key}>
              {titles[key]}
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
    </>
  )
}
