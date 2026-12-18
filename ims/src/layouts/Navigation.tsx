import { useLayoutEffect, useState } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { landings, menus, type RouteInfo } from '../router/navigation'
import { Icon } from '../components/icons/Icon'

export function Navigation({
  route,
  help,
  closeDrawer,
}: {
  route: RouteInfo
  help: () => void
  closeDrawer: () => void
}) {
  const { section } = route
  const [expanded, setExpanded] = useState(section)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    document.body.classList.toggle('compactNav', compact)
    return () => document.body.classList.remove('compactNav')
  }, [compact])
  useLayoutEffect(() => {
    setExpanded(section)
    const id = requestAnimationFrame(() =>
      document.querySelector('#rail .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
    return () => cancelAnimationFrame(id)
  }, [route])
  function toggle() {
    if (matchMedia('(max-width: 960px)').matches) {
      closeDrawer()
    } else {
      setExpanded(section)
      setCompact(!compact)
    }
  }
  return (
    <aside id="rail" aria-label="业务导航">
      <div className="navTop bar">
        <span>业务导航</span>
        <button type="button" className="ib" title="切换导航栏" aria-label="切换导航栏" onClick={toggle}>
          <Icon name={compact ? 'PanelLeftOpen' : 'PanelLeftClose'} size={18} />
        </button>
      </div>
      <nav className="railScroll" aria-label="业务模块">
        {menus.map(([name, icon, items], i) => (
          <Collapsible.Root
            key={name}
            open={expanded === i}
            onOpenChange={(value) => setExpanded(value ? i : -1)}
          >
            <div className={'navItem' + (section === i ? ' active' : '')}>
              <a
                href={'#' + landings[i]}
                title={name}
                aria-label={name}
                onClick={() => {
                  setCompact(false)
                  setExpanded(i)
                }}
              >
                <Icon name={icon} size={19} />
                <span>{name}</span>
              </a>
              <Collapsible.Trigger aria-label={(expanded === i ? '收起' : '展开') + name}>
                <Icon name="ChevronDown" size={16} />
              </Collapsible.Trigger>
            </div>
            <Collapsible.Content className="sub">
              {Object.entries(items).map(([key, label]) => (
                <a
                  key={key}
                  href={'#' + key}
                  className={route.page === key ? 'on' : ''}
                  aria-current={route.page === key ? 'page' : undefined}
                >
                  {label}
                </a>
              ))}
            </Collapsible.Content>
          </Collapsible.Root>
        ))}
      </nav>
      <div className="navBottom">
        <a href="#notices" title="系统公告" aria-current={route.page === 'notices' ? 'page' : undefined}>
          <Icon name="Bell" />
          <span>系统公告</span>
        </a>
        <button type="button" title="使用帮助" onClick={help}>
          <Icon name="CircleHelp" />
          <span>使用帮助</span>
        </button>
      </div>
    </aside>
  )
}
