import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../components/icons/Icon'
import { waterKindFor, waterPath } from '../../features/shared/water/sections'
import type { View } from '../../features/supervision/operations'
import { activeModule, modulesFor } from '../../router/audience'
import '../styles/driver-navigation.css'

export function driverHref(path: string) {
  if (globalThis.location?.hostname !== 'driver.localhost') return '#' + path
  return path === 'workbench' ? '/driver/' : '/driver/#' + path
}

function driverMenu(c: View['context']) {
  const actor = c.current ?? c.role
  const modules = modulesFor(actor)
  const kind = waterKindFor(c)
  const path = kind ? waterPath(actor, kind) : c.page === 'governance' ? 'water/manifest' : c.hash
  return { modules, selected: activeModule(modules, path) }
}

export function DriverNavigation({ context }: View) {
  const nav = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    // Keep keyboard users in the new task, without losing a restored scroll position.
    if (nav.current?.contains(document.activeElement)) {
      document.querySelector<HTMLElement>('.workspace-flow > .fleet-shell:not([hidden]) > .fleet-desk')
        ?.focus({ preventScroll: true })
    }
  }, [context.hash])

  if (context.role !== '驾驶员') return null
  const { modules, selected } = driverMenu(context)
  return (
    <nav ref={nav} className="driver-nav" aria-label="驾驶员导航">
      {modules.map(group => (
        <a key={group.name} href={driverHref(group.items[0].path)}
          aria-current={group === selected ? 'location' : undefined}>
          <Icon name={group.icon} size={21} />
          {group.name}
        </a>
      ))}
    </nav>
  )
}

export function DriverManifestViews({ context }: View) {
  if (context.role !== '驾驶员') return null
  const { selected } = driverMenu(context)
  if (!selected || selected.items.length < 2 || !selected.items.some(item => item.path === 'water/manifest')) return null
  if (context.page === 'traceability') {
    return (
      <nav className="driver-manifest-views driver-return" aria-label="联单视图">
        <a href={driverHref('water/manifest')}>
          <Icon name="ArrowRight" size={16} />返回收水联单
        </a>
      </nav>
    )
  }
  return (
    <nav className="driver-manifest-views" aria-label="联单视图">
      {selected.items.map(item => (
        <a key={item.path} href={'#' + item.path}
          aria-current={item.path === 'water/manifest' ? 'page' : undefined}>
          <Icon name={item.path === 'traceability' ? 'ScanLine' : 'ClipboardList'} size={16} />
          {item.path === 'water/manifest' ? '联单列表' : item.title}
        </a>
      ))}
    </nav>
  )
}
