import { useLayoutEffect } from 'react'
import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../../features/supervision/operations'
import type { Account } from '../../features/supervision/api/supervision.api'
import type { Panel } from '../ShellDialogs'
import { defaultPage, landings, menus } from '../../router/navigation'

export function WorkspaceHeader({
  context,
  current,
  open,
  drawer,
  setDrawer,
  collapsed,
  expand,
}: {
  context: Operations
  current: Account
  drawer: number | null
  setDrawer: (section: number | null) => void
  collapsed: boolean
  expand: () => void
  open: (panel: Panel) => void
}) {
  const { page, data } = context
  const section = context.section
  const portal = section < 0 ? '/' : '/#modules/' + landings[section]
  const selected = drawer ?? section
  useLayoutEffect(() => {
    const link = document.getElementById('module-' + selected)
    const nav = link?.parentElement
    if (!link || !nav) return
    // Scroll only the module strip. Moving the document would offset the active business page.
    const revealSelected = () => {
      const item = link.getBoundingClientRect()
      const strip = nav.getBoundingClientRect()
      if (item.left < strip.left) nav.scrollLeft += item.left - strip.left
      else if (item.right > strip.right) nav.scrollLeft += item.right - strip.right
    }
    revealSelected()
    window.addEventListener('resize', revealSelected)
    return () => window.removeEventListener('resize', revealSelected)
  }, [selected])
  const count = data.alerts.filter((a) => a.status !== '已办结').length
  return (
    <>
      <header className="top">
        <a className="brand" aria-label="危废监管平台，返回门户首页" href={portal}>
          <img width={41} alt="" src="/assets/logo.svg" />
          <div>
            危废监管平台<small>WASTE SUPERVISION</small>
          </div>
        </a>
        <a
          className="deskHome"
          href={'#' + defaultPage}
          aria-current={page === defaultPage ? 'page' : undefined}
          aria-label="监管工作台"
          title="监管工作台"
        >
          <Icon name="Gauge" size={20} />
        </a>
        <nav className="moduleNav" aria-label="业务模块">
          {menus.map(
            ([name, icon], index) =>
              landings[index] !== 'disposalOverview' && (
                <a
                  id={'module-' + index}
                  key={name}
                  href={landings[index] === 'dispatch' ? '#cockpit/screen' : '#' + landings[index]}
                  aria-current={section === index ? 'location' : undefined}
                  aria-expanded={section === index && landings[index] === 'dispatch' ? drawer === index : undefined}
                  className={selected === index ? 'selected' : ''}
                  onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                    if (
                      ['registry', 'traceability', 'analysis'].includes(landings[index]) ||
                      (landings[index] === 'dispatch' && index !== section)
                    ) {
                      setDrawer(null)
                      return
                    }
                    if (landings[index] === 'dispatch' || matchMedia('(max-width: 960px)').matches) {
                      event.preventDefault()
                      setDrawer(drawer === index ? null : index)
                    } else {
                      if (section === index && collapsed) event.preventDefault()
                      expand()
                    }
                  }}
                >
                  <Icon name={icon} size={17} />
                  {name}
                </a>
              ),
          )}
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
          <a
            className="topShortcut"
            href="#notices"
            title="系统公告"
            aria-label="系统公告"
            aria-current={page === 'notices' ? 'page' : undefined}
          >
            <Icon name="ClipboardList" size={19} />
          </a>
          <button className="topShortcut" title="使用帮助" aria-label="使用帮助" onClick={() => open('help')}>
            <Icon name="CircleHelp" size={19} />
          </button>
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
      {drawer !== null && <div className="backdrop" onClick={() => setDrawer(null)} />}
    </>
  )
}
