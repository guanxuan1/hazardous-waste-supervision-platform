import { useLayoutEffect, useRef } from 'react'
import { menus, dispatchViews } from '../router/navigation'
import { Icon } from '../components/icons/Icon'

export function Navigation({
  section,
  page,
  collapse,
  onView,
}: {
  section: number
  page: string
  collapse: () => void
  onView?: (view: string) => void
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
        {Object.entries(onView ? dispatchViews : items).map(([id, label]) => (
          <a
            key={id}
            href={onView ? '#cockpit/screen?view=' + id : '#' + id}
            onClick={
              onView
                ? (e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    e.stopPropagation()
                    onView(id)
                  }
                : undefined
            }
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
