import { Icon } from '../../components/icons/Icon'
import type { DialogProps } from '../ShellDialogs'
import { useState } from 'react'
import { resourceDetail } from '../../features/registry/records.js'
import { titles } from '../../router/navigation'
import { canVisit, modulesFor, utilityGroups, workbenchTitle } from '../../router/audience'

function search(c: DialogProps['context'], q: string) {
  const actor = c.current ?? c.role
  const hits: { label: string; category: string; run: () => void }[] = []
  if (!q) return hits

  function hit(label: string, category: string, run: () => void, extra?: unknown) {
    if (
      hits.length < 30 &&
      (label.toLowerCase().includes(q) ||
        (extra && JSON.stringify(extra).toLowerCase().includes(q)))
    )
      hits.push({ label, category, run })
  }
  const { notices, account } = utilityGroups(actor)
  const routes = new Set<string>()
  for (const group of modulesFor(actor)) {
    for (const [index, { path, title }] of group.items.entries()) {
      if (routes.has(path)) continue
      routes.add(path)
      // Searching for a module should find its landing page, not every page in the module.
      hit(title, group.name, () => c.go(path), index === 0 ? group.name : undefined)
    }
  }
  for (const item of [...notices, ...account]) {
    if (routes.has(item.path) || !canVisit(actor, item.path)) continue
    routes.add(item.path)
    hit(item.title, notices.includes(item) ? '消息中心' : '个人中心', () => c.go(item.path))
  }
  if (canVisit(actor, 'workbench') && !routes.has('workbench')) hit(workbenchTitle(actor), '工作台', () => c.go('workbench'))
  c.data.dossiers.forEach((d) => {
    const item = d as typeof d & {company?: string; kind?: string; tripNo?:string; receipt?:string; plate?:string; manifestNo?:string}
    if (!item.kind || !canVisit(actor, 'water/' + item.kind)) return
    const label = [item.id, item.company, item.tripNo, item.receipt].filter(Boolean).join('　')
    hit(label, item.status, () => c.go('water/' + item.id), [item.plate, item.manifestNo])
  })
  for (const key of ['companies', 'vehicles', 'sites', 'devices'] as const) {
    if (!canVisit(actor, key)) continue
    c.data[key].forEach((row) => hit(row.name, titles[key], () => resourceDetail(key, row, c), row))
  }
  if (canVisit(actor, 'alerts')) c.data.alerts.forEach((a) => hit(a.id + '　' + a.type, a.status, () => c.alert(a), a.company))
  return hits
}

export function Search({ context: c, close }: DialogProps) {
  const [value, set] = useState('')
  const q = value.trim().toLowerCase()
  const hits = search(c, q)
  function open(index: number) {
    if (!hits[index]) return
    close()
    hits[index].run()
  }
  return (
    <>
      <label className="lookup">
        <Icon name="Search" />
        <input
          id="finder"
          type="search"
          value={value}
          placeholder="搜索功能、企业、车次、车牌、联单或回执"
          aria-label="关键词"
          onChange={(e) => set(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            // The detail dialog focuses its close button before this keydown finishes.
            e.preventDefault()
            open(0)
          }}
        />
      </label>
      {q && <div id="matches">
        {hits.length ? (
          hits.map(({ label, category }, i) => (
            <button key={i} type="button" className="btn hit" onClick={() => open(i)}>
              {label}
              <small>{category}</small>
              <Icon name="ArrowUpRight" size={16} />
            </button>
          ))
        ) : (
          <div className="empty">未找到相关内容</div>
        )}
      </div>}
    </>
  )
}
