import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { systemLogo, systemName, systemSubtitle } from '../../../../frontend/src/components/brand'
import { changeProfile } from '../../../../frontend/src/components/account/api'
import { returnToPortal } from '../../api/session'
import { Icon } from '../../components/icons/Icon'
import type { Operations } from '../../features/supervision/operations'
import { useWorkspace } from '../../features/supervision/stores/workspace'
import type { Account } from '../../features/supervision/api/supervision.api'
import type { Panel } from '../ShellDialogs'
import { landings } from '../../router/navigation'
import { activeItem, businessEnd, modulesFor, utilityGroups } from '../../router/audience'
import { waterKindFor, waterPath } from '../../features/shared/water/sections'
import { Dropdown, MenuLinks, ModuleLink } from '../Navigation'

export function WorkspaceHeader({ context, current, open }: {
  context: Operations
  current: Account
  open: (panel: Panel) => void
}) {
  const { data, section, hash } = context
  const portal = section < 0 ? '/' : '/#modules/' + landings[section]
  const modules = useMemo(() => modulesFor(current), [current])
  const { notices, account } = utilityGroups(current)
  const kind = waterKindFor(context)
  const active = activeItem(modules, kind ? waterPath(current, kind) : hash)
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
  }, [active?.path])
  const busy = useWorkspace(s => s.pending || s.loading)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  async function logout() {
    if (busy || leaving) return
    setLeaving(true)
    setError('')
    try {
      await changeProfile({ action: 'logout' })
      returnToPortal(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '退出失败，请重试。')
      setLeaving(false)
    }
  }
  const count = data.alerts.filter(a => a.status !== '已办结').length
  const end = businessEnd(current)
  const label = end === '环境分局端' ? '环境局端' : end
  const compact = current.role === '驾驶员' || current.role === '网格员'
  const matches = (item: { path: string }) => item.path === context.page
  const notice = notices.find(matches)
  const profile = account.find(matches)
  return (
    <header className="top" data-end={current.role === '驾驶员' ? current.role : label} data-compact={compact}>
      <a className="brand" aria-label={systemName + '，返回门户首页'} href={portal}>
        <img width={41} alt="" src={systemLogo} />
        <div>{systemName}<small lang="en">{systemSubtitle}</small></div>
      </a>
      {!compact && <nav className="moduleNav" aria-label="业务模块" ref={bar}>
        {modules.map(group => <ModuleLink key={group.name} group={group} selected={active} />)}
      </nav>}
      <div className="topTools flex">
        <button className="searcher" aria-label="全局搜索" onClick={() => open('search')}>
          <Icon name="Search" size={17} />
          <span>搜索企业、车次或联单</span><kbd>/</kbd>
        </button>
        {!!notices.length && <Dropdown label={'消息中心，' + count + ' 条未办结'} className="bell" current={!active && !!notice}
          trigger={<><Icon name="Bell" size={20} />{count > 0 && <i />}</>}>
          <h3>消息中心</h3>
          <MenuLinks items={notices} selected={notice} />
        </Dropdown>}
        <Dropdown title={label + ' · ' + current.role} label={current.name + '，个人中心'} className="actor" current={!!profile}
          trigger={<><i><Icon name="UserRound" /></i><span>{compact ? current.role : label.replace(/端$/, '')}</span><Icon name="ChevronDown" size={15} /></>}>
          <h3>{current.name} · {current.role}</h3>
          <MenuLinks items={account} selected={profile} />
          <button onClick={() => open('account')}><Icon name="UserRound" size={17} />个人中心</button>
          <button onClick={() => open('help')}><Icon name="CircleHelp" size={17} />使用帮助</button>
          <button disabled={busy || leaving} onClick={logout}><Icon name="ArrowRight" size={17} />退出登录</button>
        </Dropdown>
        {error && <div className="hint warning" role="alert">{error}<button aria-label="关闭" onClick={() => setError('')}><Icon name="X" /></button></div>}
      </div>
    </header>
  )
}
