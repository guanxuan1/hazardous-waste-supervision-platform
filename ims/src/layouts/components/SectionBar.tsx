import { activeItem, modulesFor, utilityGroups } from '../../router/audience'
import type { View } from '../../features/supervision/operations'
import { Refresh } from './ScopeControls'
import { openWaterHub } from '../../features/shared/water/hub'
import { waterKindFor, waterTitle } from '../../features/shared/water/sections'

// Business navigation lives in the platform header. Only show this page's context and actions here.
export function SectionBar({ context: c }: View) {
  const actor = c.current ?? c.role
  const kind = waterKindFor(c)
  const selected = activeItem(modulesFor(actor), c.hash)
  const notice = utilityGroups(actor).notices.find(item => item.path === c.page)
  const title = kind ? waterTitle(actor, kind) : selected?.title ?? notice?.title ?? c.titles[c.page]
  const water = c.page === 'outfall' || c.page === 'water'
  return (
    <header className="section-bar">
      <h1 className="section-title">{title === '运营总览' ? '收运与处置统计' : title}</h1>
      <div className="fleet-actions">
        {water && <button type="button" className="btn ghost compact" data-water-inbox onClick={() => openWaterHub('inbox')}>待办</button>}
        <Refresh />
      </div>
    </header>
  )
}
