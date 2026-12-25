import { useLayoutEffect, useRef } from 'react'
import { dispatchGroups, dispatchViews } from '../router/navigation'
import { canVisit } from '../router/audience'
import type { Account } from '../features/supervision/api/supervision.api'
import { Icon } from '../components/icons/Icon'

// Only the map uses a temporary navigation drawer. Other modules use the top bar.
export function Navigation({ current, page, collapse, onView }: {
  current: Account
  page: string
  collapse: () => void
  onView: (view: string) => void
}) {
  const rail = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    rail.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [page])

  return (
    <aside id="rail" aria-label="收运调度导航" ref={rail}>
      <div className="navTop bar">
        <span><Icon name="Truck" size={19} />收运调度</span>
        <button type="button" className="ib" title="收起导航" aria-label="收起导航" onClick={collapse}>
          <Icon name="X" size={18} />
        </button>
      </div>
      <nav className="railScroll sub" aria-label="收运调度二级菜单">
        {dispatchGroups.map(({ name, views }) => {
          const allowed = views.filter(id => canVisit(current, 'cockpit/screen?view=' + id))
          if (!allowed.length) return null
          return (
            <section key={name} className="dispatch-group" aria-label={name}>
              <h3>{name}</h3>
              {allowed.map(id => (
                <a key={id} href={'#cockpit/screen?view=' + id}
                  className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined}
                  onClick={event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    event.stopPropagation()
                    onView(id)
                  }}>{dispatchViews[id]}</a>
              ))}
            </section>
          )
        })}
      </nav>
    </aside>
  )
}
