import { useLayoutEffect, useRef } from 'react'
import { menus, dispatchGroups, dispatchViews } from '../router/navigation'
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

  function link(id: string, label: string) {
    return (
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
    )
  }
  return (
    <aside id="rail" aria-label={name + '导航'} ref={rail}>
      <div className="navTop bar">
        <span>
          <Icon name={icon} size={19} />
          {name}
        </span>
        <button type="button" className="ib" title="收起导航" aria-label="收起导航" onClick={collapse}>
          <Icon name={onView ? 'X' : 'PanelLeftClose'} size={18} />
        </button>
      </div>
      <nav className="railScroll sub" aria-label={name + '二级菜单'}>
        {onView
          ? dispatchGroups.map(({ name, views }) => (
              <section key={name} className="dispatch-group" aria-label={name}>
                <h3>{name}</h3>
                {views.map((id) => link(id, dispatchViews[id]))}
              </section>
            ))
          : Object.entries(items).map(([id, label]) => link(id, label))}
      </nav>
    </aside>
  )
}
