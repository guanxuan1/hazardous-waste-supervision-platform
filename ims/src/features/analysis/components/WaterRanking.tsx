import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { csv, fmt, kv, modal } from '../../../components/operations/ui.js'
import type { MonthlyGeneration } from '../../supervision/api/supervision.api'
import { useWorkspace } from '../../supervision/stores/workspace'
import { waterRanking } from '../panorama'
import { PlotTitle } from './PanoramaPlots'

type Props = { reports?: MonthlyGeneration[]; expand?: () => void }

export function WaterRanking({ reports, expand }: Props) {
  const { date, zone } = useWorkspace((s) => s.scope)
  const filter = useWorkspace((s) => s.filter)
  const [search, setSearch] = useState('')
  const { month, rows, peak, cutoff } = waterRanking(reports ?? [], date, zone)
  const query = search.trim().toLowerCase()
  const list = expand ? rows.slice(0, 5) : rows.filter((r) => r.company.toLowerCase().includes(query))

  function download() {
    csv(month + ' 废水量排行', [
      ['排名', '企业名称', '辖区', '月报月份', '废水产生量（吨）'],
      ...list.map((r) => [r.rank, r.company, r.zone, r.period, r.generated]),
    ])
  }

  return (
    <section className={expand ? 'op-panel op-ranks' : 'op-ranks op-ranks-full panel stack'}>
      {expand ? (
        <PlotTitle title="废水量排行">
          <small>{month}</small>
          <button onClick={expand}>全部企业 <Icon name="ArrowUpRight" size={15} /></button>
        </PlotTitle>
      ) : (
        <>
          <div className="bar">
            <h2>废水量排行</h2>
            <button className="btn" onClick={download} disabled={!list.length}>
              <Icon name="Download" size={16} />导出
            </button>
          </div>
          <div className="bar">
            <span aria-live="polite">{month} 企业月报 · {zone || '全部辖区'} · {list.length} 家</span>
            <input type="search" aria-label="搜索企业名称" placeholder="搜索企业名称"
              value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
          </div>
        </>
      )}
      {!rows.length ? (
        <div className="op-empty">
          {reports ? month + ' 暂无可见的企业月报' : '暂未获取到废水月报数据'}
          {cutoff && cutoff >= '2026-01-01' && (
            <button onClick={() => filter({ date: cutoff })}>切换截止日至 {cutoff} ↗</button>
          )}
        </div>
      ) : !list.length ? (
        <p className="op-empty">未找到符合条件的企业</p>
      ) : (
        <div className="op-bars" aria-label={month + ' 企业月报废水产生量，按吨数降序'}>
          {list.map((r) => (
            <button
              key={r.company}
              data-leading={r.rank <= 3}
              title={r.company + ' · ' + month + ' 月报废水产生量'}
              onClick={() => modal(r.company, kv([
                ['月报月份', month], ['辖区', r.zone],
                ['废水产生量', fmt(r.generated) + ' 吨'], ['当前排名', r.rank + ' / ' + rows.length],
              ]))}
            >
              <b>{String(r.rank).padStart(2, '0')}</b>
              <span>{r.company}</span>
              <strong>{fmt(r.generated)} 吨</strong>
              <progress aria-hidden="true" value={r.generated} max={peak || 1} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
