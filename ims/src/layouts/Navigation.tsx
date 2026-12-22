import { useLayoutEffect, useRef } from 'react'
import { menus } from '../router/navigation'
import { Icon } from '../components/icons/Icon'

export function Navigation({
  section,
  page,
  collapse,
}: {
  section: number
  page: string
  collapse: () => void
}) {
  const rail = useRef<HTMLElement>(null)
  const [name, icon, items] = menus[section]
  useLayoutEffect(() => {
    rail.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [section, page])

  return (
    <aside id="rail" aria-label={name + '导航'} ref={rail}>
      <div className="navTop bar">
        <span>
          <Icon name={icon} size={19} />
          {name}
        </span>
        <button type="button" className="ib" title="收起导航" aria-label="收起导航" onClick={collapse}>
          <Icon name="PanelLeftClose" size={18} />
        </button>
      </div>
      <nav className="railScroll sub" aria-label={name + '二级菜单'}>
        {Object.entries(items).map(([id, label]) => (
          <a
            key={id}
            href={'#' + id}
            className={page === id ? 'on' : ''}
            aria-current={page === id ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
    </aside>
  )
}
