import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../components/icons/Icon'
import type { BusinessModule, Item } from '../router/audience'

// Keep the link order in the DOM even when the top strip scrolls on a narrow display.
export function Dropdown({ label, trigger, className, children, title, current = false }: {
  label: string
  title?: string
  trigger: ReactNode
  className: string
  children: ReactNode
  current?: boolean
}) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [opened, show] = useState(false)
  const focusLast = useRef(false)

  useLayoutEffect(() => {
    if (!opened) return
    const anchor = button.current!
    const menu = panel.current!
    const strip = anchor.closest('.moduleNav')
    const position = () => {
      const rect = anchor.getBoundingClientRect()
      const edge = document.documentElement.clientWidth - menu.offsetWidth - 10
      const x = rect.left - (menu.offsetWidth > 320 ? (menu.offsetWidth - rect.width) / 2 : 0)
      menu.style.left = Math.max(10, Math.min(edge, x)) + 'px'
    }
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) show(false)
    }
    const dismiss = () => show(false)
    position()
    const items = menu.querySelectorAll<HTMLElement>('a,button:not(:disabled)')
    const first = focusLast.current ? items[items.length - 1] : menu.querySelector<HTMLElement>('[aria-current]') ?? items[0]
    first?.focus({ preventScroll: true })
    first?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('hashchange', dismiss)
    window.addEventListener('resize', position)
    strip?.addEventListener('scroll', position)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('hashchange', dismiss)
      window.removeEventListener('resize', position)
      strip?.removeEventListener('scroll', position)
    }
  }, [opened])

  return (
    <div className="nav-unit" ref={root} onKeyDown={event => {
      if (!opened) return
      if (event.key === 'Escape') {
        event.preventDefault()
        show(false)
        button.current?.focus()
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const links = Array.from(panel.current!.querySelectorAll<HTMLElement>('a,button:not(:disabled)'))
      const index = links.indexOf(document.activeElement as HTMLElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length
      links[next]?.focus()
    }}>
      <button type="button" ref={button} className={className + (current ? ' selected' : '')}
        title={title} aria-label={label} aria-expanded={opened} aria-controls={opened ? id : undefined}
        aria-current={current ? 'location' : undefined}
        onClick={() => { focusLast.current = false; show(!opened) }}
        onKeyDown={event => {
          if (opened || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
          event.preventDefault()
          focusLast.current = event.key === 'ArrowUp'
          show(true)
        }}>{trigger}</button>
      {opened && <div id={id} className="nav-popup" ref={panel} role="group" aria-label={label}
        onClick={event => {
          if ((event.target as Element).closest('a,button')) {
            show(false)
            button.current?.focus({ preventScroll: true })
          }
        }}>
        {children}
      </div>}
    </div>
  )
}

const icons: Record<string, string> = {
  'water/filing': 'Building2', 'water/annual': 'CalendarDays', 'water/manifest': 'ClipboardList',
  'water/agreement': 'FileCheck2', 'water/pickup': 'Truck', 'outfall/pickup': 'Truck',
  'outfall/outlet': 'Recycle', 'governance/gate': 'Search', 'governance/bills': 'Scale',
  'cockpit/screen': 'Gauge', traceability: 'ScanLine', alerts: 'ShieldAlert', messages: 'Bell',
  review: 'ClipboardCheck', signals: 'Search', grid: 'MapPin', quarter: 'ChartPie', cross: 'Scale',
  variance: 'ChartSpline', companies: 'Building2', people: 'UserRound', sites: 'MapPin',
  vehicles: 'Truck', devices: 'Activity', workbench: 'ClipboardList', platform: 'Gauge',
  maintenance: 'Activity', models: 'Layers', users: 'UserRound', logs: 'ClipboardList',
}
export function MenuLinks({ items, selected }: { items: Item[]; selected?: Item }) {
  return <>{items.map(item => (
    <a key={item.path} href={'#' + item.path} aria-current={selected?.path === item.path ? 'page' : undefined}>
      <Icon name={icons[item.path] ?? 'FolderOpen'} size={17} />{item.title}
      {selected?.path === item.path && <Icon name="CheckCheck" size={16} />}
    </a>
  ))}</>
}

export function ModuleLink({ group, selected }: { group: BusinessModule; selected?: Item }) {
  const { name, items, columns } = group
  const active = !!selected && items.includes(selected)
  if (items.length === 1) return (
    <a className={'nav-link' + (active ? ' selected' : '')} href={'#' + items[0].path}
      aria-current={active ? 'page' : undefined}>{name}</a>
  )
  return (
    <Dropdown label={name} className="nav-link" current={active}
      trigger={<>{name}<Icon name="ChevronDown" size={14} /></>}>
      {columns ? <div className="nav-columns">
        <section><h3>{columns[0]}</h3><MenuLinks items={items.slice(0, columns[2])} selected={selected} /></section>
        <section><h3>{columns[1]}</h3><MenuLinks items={items.slice(columns[2])} selected={selected} /></section>
      </div> : <MenuLinks items={items} selected={selected} />}
    </Dropdown>
  )
}
