import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { btn, esc, link, tag, fmt, modal, csv } from '../../components/operations/ui.js'
import { Icon } from '../../components/icons/Icon'
import { useWorkspace } from '../supervision/stores/workspace'
import { CollectionMap, Metrics, type View } from './Overview'
import { report, type ReportItem, type Weight } from './metrics'

const charts: Record<string, [Weight | 'alerts', string, string]> = {
  generation: ['amount', '申报量', '吨'],
  transport: ['handover', '交接量', '吨'],
  treatment: ['disposed', '处置量', '吨'],
  risks: ['alerts', '预警数', '条'],
}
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
function CompanyTable({ rows, title, show }: Details) {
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
export default function AnalysisPage({ context: c }: View) {
  const scope = useWorkspace((s) => s.scope)
  const [key, label, unit] = charts[c.page] || charts.generation
  const { ranking, history, start } = report(c.data, scope, key)
  const batches = history.flatMap((item) => item.list)
  const alerts = history.flatMap((item) => item.issues)
  const show = (r: ReportItem) =>
    modal(
      r.name + '　明细',
      '<h3>批次（' +
        r.list.length +
        '）</h3>' +
        r.list
          .map((b) =>
            btn(
              esc(b.id) + '　' + esc(b.waste) + '　' + fmt(b.amount) + ' 吨　' + tag(b.status),
              () => c.detail(b.id),
              'hit',
            ),
          )
          .join('') +
        '<h3>预警（' +
        r.alerts +
        '）</h3>' +
        r.issues
          .map((a) => btn(esc(a.id) + '　' + esc(a.type) + '　' + tag(a.status), () => c.alert(a), 'hit'))
          .join(''),
    )
  return (
    <div className="stack">
      <Metrics context={c} />
      {c.page === 'cockpit' && (
        <div className="double">
          <CollectionMap context={c} />
          <section className="panel stack">
            <h2>园区运行概况</h2>
            {Array.from(new Set(batches.map((b) => b.zone))).map((zone) => (
              <button
                key={zone}
                className="btn hit"
                onClick={() =>
                  modal(
                    zone,
                    batches
                      .filter((b) => b.zone === zone)
                      .map((b) => link(esc(b.id) + '　' + esc(b.company), 'trace/' + b.id, 'hit'))
                      .join(''),
                  )
                }
              >
                {zone}　{batches.filter((b) => b.zone === zone).length} 批　
                {alerts.filter((a) => a.zone === zone).length} 条预警 <Icon name="ArrowUpRight" />
              </button>
            ))}
            <a className="btn primary" href="#home">
              打开监管工作台
            </a>
          </section>
        </div>
      )}
      <div className="double reportCharts">
        <section className="panel stack">
          <div className="bar">
            <h2>
              {label}趋势（{unit}）
            </h2>
            <small>
              {start} 至 {scope.date}
            </small>
          </div>
          <div className="h-[236px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={history} margin={{ top: 22, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#e0ebe2" vertical={false} />
                <XAxis
                  dataKey="name"
                  tickFormatter={(name) => String(name).slice(5)}
                  tick={{ fill: '#476657', fontSize: 12 }}
                />
                <YAxis width={52} tick={{ fill: '#476657', fontSize: 12 }} />
                <Tooltip cursor={{ fill: '#eef6eb' }} />
                <Bar
                  dataKey={key}
                  name={label}
                  unit={unit}
                  fill="#327c53"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={52}
                  isAnimationActive={false}
                  label={scope.span <= 14 ? { position: 'top', fill: '#335846', fontSize: 12 } : false}
                  onClick={(_, idx) => show(history[idx])}
                  style={{ cursor: 'pointer' }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details>
            <summary className="cursor-pointer text-sm">按日查看明细</summary>
            {history.map((item) => (
              <button key={item.name} className="btn hit" onClick={() => show(item)}>
                {item.name}　{fmt(item[key], 0)} {unit}
              </button>
            ))}
          </details>
        </section>
        <section className="panel stack">
          <h2>企业{label}排行</h2>
          {ranking.slice(0, 5).map((item) => (
            <button key={item.name} className="rank" onClick={() => show(item)}>
              <span className="bar">
                {item.name}
                <strong>
                  {fmt(item[key], 0)} {unit}
                </strong>
              </span>
              <i style={{ width: (item[key] / (ranking[0][key] || 1)) * 100 + '%' }} />
            </button>
          ))}
          {!ranking.length && <p>暂无数据</p>}
        </section>
      </div>
      <div className="hint">
        按申报日期汇总同批次的最新数量，退回申报不计入。预警按生成日期汇总，办结率为其中已办结工单的占比。
      </div>
      <CompanyTable title={c.titles[c.page] + ' · 企业明细'} rows={ranking} show={show} />
    </div>
  )
}
