import { CompanyCard, measures } from './Measures'
import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt, csv } from '../../../components/operations/ui.js'
import type { ReportItem } from '../metrics'
const headers = [
  '企业名称',
  '申报量 (吨)',
  '交接量 (吨)',
  '签收量 (吨)',
  '处置量 (吨)',
  '预警数',
  '工单办结率',
]
function cells(item: ReportItem) {
  return [
    item.name,
    fmt(item.amount),
    fmt(item.handover),
    fmt(item.received),
    fmt(item.disposed),
    item.alerts,
    item.alerts ? ((item.closed / item.alerts) * 100).toFixed(1) + '%' : '—',
  ]
}
type Details = { rows: ReportItem[]; title: string; show: (r: ReportItem) => void }
export function CompanyTable({ rows, title, show }: Details) {
  const [search, set] = useState('')
  const [current, turn] = useState(1)
  const list = rows.filter((row) => row.name.toLowerCase().includes(search.toLowerCase().trim()))
  const key = 'company-view:' + title
  const [graphic, change] = useState(() => {
    try {
      return sessionStorage.getItem(key) !== 'table'
    } catch {
      return true
    }
  })
  const limit = graphic ? 9 : 10
  const count = Math.max(1, Math.ceil(list.length / limit))
  const page = Math.min(count, current)
  const part = list.slice((page - 1) * limit, page * limit)
  const peak = list.reduce((max, r) => Math.max(max, ...measures.map((m) => r[m.field])), 0.001)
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
    <section className="panel gridcard">
      <div className="bar">
        <div className="view-heading">
          <h2>{title}</h2>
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
          <button className="btn" onClick={() => csv(title, [headers, ...list.map(cells)])}>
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
            {part.map((row) => (
              <CompanyCard key={row.name} row={row} peak={peak} open={() => show(row)} />
            ))}
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[...headers, '操作'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {part.map((row) => (
                  <tr key={row.name}>
                    {cells(row).map((v, i) => (
                      <td data-label={headers[i]} key={headers[i]}>
                        {v}
                      </td>
                    ))}
                    <td data-label="操作">
                      <button className="btn ghost" onClick={() => show(row)}>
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
