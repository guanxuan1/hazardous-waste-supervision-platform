import { CompanyCard, companyWeight, measures } from './Measures'
import { useEffect, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt, csv } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'
import type { ReportMetric } from '../hooks/useReport'
import '../styles/company-ranking.css'

const details = [
  { field: 'name', label: '企业名称' },
  ...measures.map(({ field, label }) => ({ field, label: label + ' (吨)' })),
  { field: 'alerts', label: '预警数' },
  { field: 'closed', label: '工单办结率' },
] as const
const ranked = [{ field: 'rank', label: '排名' }, ...details] as const
type Details = {
  rows: ReportItem[]
  title: string
  show: (r: ReportItem) => void
  metric?: ReportMetric
  onMeasure?: (index: number) => void
}

export function CompanyTable({ rows, title, show, metric, onMeasure }: Details) {
  const [search, set] = useState('')
  const [current, turn] = useState(1)
  useEffect(() => turn(1), [metric?.field])
  const heading = metric ? '企业' + metric.label + '排行' : title
  const columns = metric ? ranked : details
  const query = search.trim().toLowerCase()
  // Keep each company's position in the selected period and zone when searching or paging.
  const list = rows
    .map((row, i) => ({ row, rank: i + 1 }))
    .filter(({ row }) => row.name.toLowerCase().includes(query))
  const leading = metric ? list[0]?.row[metric.field] || 1 : 1
  function cells({ row, rank }: (typeof list)[number]) {
    return columns.map(({ field }) => {
      if (field === 'rank') return rank
      if (field === 'name' || field === 'alerts') return row[field]
      if (field === 'closed') return row.alerts ? ((row.closed / row.alerts) * 100).toFixed(1) + '%' : '—'
      return fmt(companyWeight(row, field, !!metric))
    })
  }
  const key = 'company-view:' + title
  const [graphic, change] = useState(() => {
    try {
      const saved = sessionStorage.getItem(key)
      return metric ? saved === 'graphic' : saved !== 'table'
    } catch {
      return !metric
    }
  })
  const limit = graphic ? 9 : 10
  const count = Math.max(1, Math.ceil(list.length / limit))
  const page = Math.min(count, current)
  const part = list.slice((page - 1) * limit, page * limit)
  const peak = list.reduce((max, { row }) => Math.max(max, ...measures.map((m) => row[m.field])), 0.001)
  function select(cards: boolean) {
    turn(1 + Math.floor(((page - 1) * limit) / (cards ? 9 : 10)))
    change(cards)
    try {
      sessionStorage.setItem(key, cards ? 'graphic' : 'table')
    } catch {
      /* Session storage may be unavailable. */
    }
  }
  function filter(q: string) {
    set(q)
    turn(1)
  }
  return (
    <section className={metric ? 'panel gridcard company-ranking' : 'panel gridcard'}>
      <div className="bar">
        <div className="view-heading">
          <h2>
            {heading}
            {metric && <small aria-live="polite">{list.length} 家</small>}
          </h2>
          <div className="view-switch" role="group" aria-label="展示方式">
            <button type="button" aria-pressed={graphic} data-view="graphic" onClick={() => select(true)}>
              <Icon name="ChartNoAxesCombined" size={15} />
              对比卡
            </button>
            <button type="button" aria-pressed={!graphic} data-view="table" onClick={() => select(false)}>
              <Icon name="Layers" size={15} />
              表格
            </button>
          </div>
        </div>
        <div className="flex">
          <button
            className="btn"
            onClick={() => csv(heading, [columns.map((c) => c.label), ...list.map(cells)])}
          >
            <Icon name="Download" size={16} />
            导出
          </button>
        </div>
      </div>
      <div className="flex filters">
        <label className="lookup">
          <Icon name="Search" size={16} />
          <input
            type="search"
            value={search}
            aria-label="搜索企业名称"
            placeholder="搜索企业名称"
            onChange={(e) => filter(e.currentTarget.value)}
          />
        </label>
        <button className="btn ghost" onClick={() => filter('')}>
          重置
        </button>
      </div>
      <div className="results">
        {graphic ? (
          <div className="lg-visual batch-deck">
            {part.map(({ row, rank }) => (
              <CompanyCard
                key={row.name}
                row={row}
                rank={metric ? rank : undefined}
                peak={peak}
                open={() => show(row)}
              />
            ))}
          </div>
        ) : (
          <div className="scroll">
            <table aria-label={heading}>
              <thead>
                <tr>
                  {columns.map(({ field, label }) => {
                    const index = measures.findIndex((m) => m.field === field)
                    const active = metric?.field === field
                    return (
                      <th key={field} scope="col" aria-sort={active ? 'descending' : undefined}>
                        {onMeasure && index >= 0 ? (
                          <button
                            type="button"
                            onClick={() => onMeasure(index)}
                            title={'按' + measures[index].label + '从高到低排列'}
                          >
                            {label}
                            <Icon name="ChevronDown" size={14} />
                          </button>
                        ) : (
                          label
                        )}
                      </th>
                    )
                  })}
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {part.map((entry) => (
                  <tr key={entry.row.name}>
                    {cells(entry).map((value, i) => {
                      const { field, label } = columns[i]
                      return (
                        <td data-label={label} key={field}>
                          {metric && field === metric.field && value !== '—' ? (
                            <span className="company-value">
                              {value}
                              <i aria-hidden>
                                <b style={{ width: (100 * entry.row[metric.field]) / leading + '%' }} />
                              </i>
                            </span>
                          ) : (
                            value
                          )}
                        </td>
                      )
                    })}
                    <td data-label="操作">
                      <button className="btn ghost" onClick={() => show(entry.row)}>
                        明细
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!list.length && <div className="empty">未找到符合条件的记录</div>}
        <div className="pager bar">
          <small>共 {list.length} 条</small>
          <div className="flex">
            {Array.from({ length: count }, (_, i) => (
              <button
                key={i}
                aria-current={page === i + 1 ? 'page' : undefined}
                onClick={() => turn(i + 1)}
                className={'btn compact ' + (page === i + 1 ? 'primary' : '')}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
