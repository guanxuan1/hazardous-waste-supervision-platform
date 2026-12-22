import { Icon } from '../../components/icons/Icon'
import type { DialogProps } from '../ShellDialogs'
import { useState } from 'react'
import { resourceDetail } from '../../features/registry/records.js'
import { dispatchViews, titles } from '../../router/navigation'
export function Search({ context: c, close }: DialogProps) {
  const [value, set] = useState('')
  const q = value.trim().toLowerCase()
  const hits: { label: string; category: string; run: () => void }[] = []
  function hit(label: string, category: string, run: () => void, extra?: unknown) {
    if (
      hits.length < 30 &&
      ((label + category).toLowerCase().includes(q) ||
        (extra && JSON.stringify(extra).toLowerCase().includes(q)))
    )
      hits.push({ label, category, run })
  }
  if (q)
    for (const [view, title] of Object.entries(dispatchViews)) {
      hit(title, '收运调度大屏', () => c.go('cockpit/screen?view=' + view))
    }
  Object.entries(titles).forEach(([k, title]) => hit(title, '功能入口', () => c.go(k)))
  c.data.batches.forEach((b) => hit(b.id + '　' + b.company, b.status, () => c.detail(b.id), b))
  for (const key of ['companies', 'vehicles', 'sites', 'devices'] as const) {
    c.data[key].forEach((row) => hit(row.name, titles[key], () => resourceDetail(key, row, c), row))
  }
  c.data.alerts.forEach((a) => hit(a.id + '　' + a.type, a.status, () => c.alert(a), a.company))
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
          placeholder="搜索功能、企业、批次、车牌、联单或回执"
          aria-label="关键词"
          onChange={(e) => set(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) open(0)
          }}
        />
      </label>
      <div id="matches">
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
      </div>
    </>
  )
}
