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
  const count = Math.max(1, Math.ceil(list.length / 10))
  const page = Math.min(count, current)
  function filter(q: string) {
    set(q)
    turn(1)
  }
  return (
    <section className="panel gridcard">
      <div className="bar">
        <h2>{title}</h2>
        <button className="btn" onClick={() => csv(title, [headers, ...list.map(cells)])}>
          <Icon name="Download" size={16} />
          导出
        </button>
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
            {list.slice((page - 1) * 10, page * 10).map((row) => (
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
        {!list.length && <div className="empty">未找到符合条件的记录</div>}
      </div>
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
    </section>
  )
}
