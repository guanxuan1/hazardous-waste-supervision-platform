import { useLayoutEffect, useMemo, useRef } from 'react'
import { activeModule, modulesFor } from '../../router/audience'
import type { View } from '../../features/supervision/operations'
import { Icon } from '../../components/icons/Icon'
import { Refresh } from './ScopeControls'
import { waterKindFor, waterTitle } from '../../features/shared/water/sections'

export function SectionBar({ context: c }: View) {
  const actor = c.current ?? c.role
  const modules = useMemo(() => modulesFor(actor), [actor])
  const group = activeModule(modules, c.hash)
  const path = c.hash.slice(1).split('?')[0]
  const water = c.page === 'outfall' || c.page === 'water'
  const ownTabs = water || ['workbench', 'governance'].includes(c.page)
  const tabs = ownTabs ? [] : group?.items ?? []
  const selected = tabs.find(x => x.path === path) ?? tabs.find(x => x.path === c.page)
  const current = group?.items.find(x => x.path === path)
  const kind = waterKindFor(c)
  const title = kind ? waterTitle(actor, kind) : current?.title ?? c.titles[c.page]
  const nav = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const strip = nav.current
    const item = strip?.querySelector<HTMLElement>('[aria-current]')
    if (!strip || !item) return
    strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2
  }, [c.hash])
  return (
    <header className="section-bar">
      <h1 className="section-title">
        <Icon name={group?.icon ?? (water ? 'Droplets' : 'Gauge')} size={19} />
        {tabs.length > 1 && group && selected ? <>{group.name}<span className="archive-sr"> · {title}</span></> : title}
      </h1>
      {tabs.length > 1 && <nav ref={nav} aria-label={group!.name + '二级菜单'}>
        {tabs.map(item => <a href={'#' + item.path} key={item.path}
          aria-current={item === selected ? 'page' : undefined}>{item.title}</a>)}
      </nav>}
      <div className="fleet-actions"><Refresh /></div>
    </header>
  )
}
