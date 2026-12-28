import { useLayoutEffect, useMemo, useRef } from 'react'
import { systemLogo, systemName, systemSubtitle } from '../../../../frontend/src/components/brand'
import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../../features/supervision/operations'
import type { Account } from '../../features/supervision/api/supervision.api'
import type { Panel } from '../ShellDialogs'
import { landings } from '../../router/navigation'
import { activeModule, businessEnd, canVisit, modulesFor, workbenchTitle } from '../../router/audience'
import { waterKindFor } from '../../features/shared/water/sections'

export function WorkspaceHeader({
  context, current, open, drawer, setDrawer,
}: {
  context: Operations
  current: Account
  drawer: number | null
  setDrawer: (section: number | null) => void
  open: (panel: Panel) => void
}) {
  const { page, data, section, hash } = context
  const portal = section < 0 ? '/' : '/#modules/' + landings[section]
  const modules = useMemo(() => modulesFor(current), [current])
  const kind = waterKindFor(context)
  const active = activeModule(modules, kind ? page + '/' + kind : hash)
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const nav = bar.current
    const link = nav?.querySelector('.selected')
    if (!nav || !link) return
    const reveal = () => {
      const item = link.getBoundingClientRect()
      const strip = nav.getBoundingClientRect()
      if (item.left < strip.left) nav.scrollLeft += item.left - strip.left
      else if (item.right > strip.right) nav.scrollLeft += item.right - strip.right
    }
    reveal()
    window.addEventListener('resize', reveal)
    return () => window.removeEventListener('resize', reveal)
  }, [active])
  const count = data.alerts.filter(a => a.status !== '已办结').length
  const end = businessEnd(current)
  const desk = workbenchTitle(current)
  return (
    <>
      <header className="top" data-end={end}>
        <a className="brand" aria-label={systemName + '，返回门户首页'} href={portal}>
          <img width={41} alt="" src={systemLogo} />
          <div>{systemName}<small lang="en">{systemSubtitle}</small></div>
        </a>
        <a className="deskHome" href="#workbench" aria-current={page === 'workbench' ? 'page' : undefined}
          aria-label={desk} title={desk}>
          <Icon name="Gauge" size={20} />
        </a>
        <nav className="moduleNav" aria-label="业务模块" ref={bar}>
          {modules.map((group, index) => {
            const link = group.items[0].path
            const dispatch = page === 'dispatch' && link.startsWith('cockpit/screen')
            return (
              <a key={group.name} id={dispatch ? 'module-' + section : 'nav-' + index} href={'#' + link}
                aria-current={active === group ? 'location' : undefined}
                aria-expanded={dispatch ? drawer !== null : undefined}
                className={active === group ? 'selected' : ''}
                onClick={event => {
                  if (!dispatch || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                  event.preventDefault()
                  setDrawer(drawer === null ? section : null)
                }}>
                <Icon name={group.icon} size={17} />{group.name}
              </a>
            )
          })}
        </nav>
        <div className="topTools flex">
          <small className="identity-scope" title={current.company || current.zone || current.role}>
            {end}
          </small>
          <button className="searcher" aria-label="全局搜索" onClick={() => open('search')}>
            <Icon name="Search" size={17} />
            <span>搜索企业、批次或联单</span><kbd>/</kbd>
          </button>
          {canVisit(current,'alerts') && <a href="#alerts" className="bell" aria-label={'风险预警 ' + count + ' 条'}>
            <Icon name="Bell" size={21} />{count > 0 && <i />}
          </a>}
          <a className="topShortcut" href="#notices" title="系统公告" aria-label="系统公告"
            aria-current={page === 'notices' ? 'page' : undefined}>
            <Icon name="ClipboardList" size={19} />
          </a>
          <button className="topShortcut" title="使用帮助" aria-label="使用帮助" onClick={() => open('help')}>
            <Icon name="CircleHelp" size={19} />
          </button>
          <button className="actor"
            title={end + ' · ' + current.role}
            aria-label={current.name + '，个人中心'}
            aria-haspopup="dialog" onClick={() => open('account')}>
            <i><Icon name="UserRound" /></i><span>{current.name}</span>
            <Icon name="ChevronDown" size={15} />
          </button>
        </div>
      </header>
      {drawer !== null && <div className="backdrop" onClick={() => setDrawer(null)} />}
    </>
  )
}
