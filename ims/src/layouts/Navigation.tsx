import { useEffect, useState } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { menus, type RouteInfo } from '../router/navigation'
import { Icon } from '../components/icons/Icon'

export function Navigation({ route, help }: { route: RouteInfo; help: () => void }) {
  const { page, section } = route
  const [active, setActive] = useState(section < 0 ? 1 : section)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    document.body.classList.toggle('compactNav', compact)
    return () => document.body.classList.remove('compactNav')
  }, [compact])
  useEffect(() => {
    setActive(section < 0 ? 1 : section)
    const id = requestAnimationFrame(() =>
      document.querySelector('#rail .on')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(id)
  }, [section, page])
  function toggle() {
    if (matchMedia('(max-width: 960px)').matches) document.body.classList.remove('drawerOpen')
    else setCompact(!compact)
  }
  return (
    <aside id="rail" aria-label="业务导航">
      <div className="navTop bar">
        <span>业务导航</span>
        <button type="button" className="ib" title="切换导航栏" aria-label="切换导航栏" onClick={toggle}>
          <Icon name={compact ? 'PanelLeftOpen' : 'PanelLeftClose'} size={20} />
        </button>
      </div>
      <div className="mobileShortcut">
        <a className="btn ghost" href="#home">
          监管工作台
        </a>
        <a className="btn ghost" href="#notices">
          系统公告
        </a>
      </div>
      <div className="railScroll">
        {menus.map(([name, icon, items], i) => (
          <Collapsible.Root
            key={name}
            open={active === i}
            onOpenChange={(open) => {
              setActive(compact || open ? i : -1)
              setCompact(false)
            }}
          >
            <Collapsible.Trigger title={name} className={'navItem' + (active === i ? ' open' : '')}>
              <Icon name={icon} size={20} />
              <span>{name}</span>
              <Icon name="ChevronDown" size={16} />
            </Collapsible.Trigger>
            <Collapsible.Content className="sub">
              {Object.entries(items).map(([key, label]) => (
                <a
                  key={key}
                  href={'#' + key}
                  className={page === key ? 'on' : ''}
                  aria-current={page === key ? 'page' : undefined}
                >
                  {label}
                </a>
              ))}
            </Collapsible.Content>
          </Collapsible.Root>
        ))}
      </div>
      <div className="navBottom">
        <button type="button" className="btn ghost" onClick={help}>
          <Icon name="CircleHelp" />
          <span>使用帮助</span>
        </button>
      </div>
    </aside>
  )
}
