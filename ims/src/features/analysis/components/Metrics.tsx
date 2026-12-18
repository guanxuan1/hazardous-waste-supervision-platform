import type { CSSProperties } from 'react'
import { dateAt, summary } from '../metrics'
import { btn, esc, fmt, link, modal, tag } from '../../../components/operations/ui.js'
import { Icon } from '../../../components/icons/Icon'
import { useWorkspace } from '../../supervision/stores/workspace'
import type { View } from '../../supervision/operations'
function MiniChart({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const pts = values.map((v, i) => [
    2 + (i * 93) / (values.length - 1),
    max === min ? 22 : 37 - ((v - min) * 29) / (max - min),
  ])
  let d = 'M' + pts[0].join(' ')
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1],
      [x, y] = pts[i]
    d += ' C' + [a + 4, b, x - 4, y, x, y].join(' ')
  }
  return (
    <svg className="trend" viewBox="0 0 100 48" aria-hidden>
      <path fill="currentColor" opacity=".08" d={d + ' V45 H2Z'} />
      <path fill="none" stroke="currentColor" strokeWidth="2" d={d} />
      <circle cx="95" cy={pts[pts.length - 1][1]} r="3.5" stroke="var(--at-panel)" fill="currentColor" />
    </svg>
  )
}

export function Metrics({ context: c }: View) {
  const scope = useWorkspace((s) => s.scope)
  const { zone, date, span } = scope
  const series = Array.from({ length: 7 }, (_, i) => summary(c.data, { ...scope, date: dateAt(date, i - 6) }))
  const curr = series[6],
    prior = summary(c.data, { ...scope, date: dateAt(date, -span) })
  const prefix = span === 1 ? (date === c.today ? '今日' : '当日') : '期间'
  const items = [
    ['纳管企业', '家', 'Building2', 'companies', 'var(--at-blue)'],
    [prefix + '申报量', '吨', 'PackageOpen', 'batches', 'var(--at-accent)'],
    [prefix + '交接量', '吨', 'Truck', 'handover', 'var(--at-violet)'],
    [prefix + '处置量', '吨', 'Recycle', 'disposal', '#8eecc7'],
    ['待核查预警', '条', 'TriangleAlert', 'alerts', 'var(--at-warn)'],
  ]
  function drill(i: number) {
    const [title, , , page] = items[i]
    const key = i === 1 ? 'amount' : i === 2 ? 'handover' : 'disposed'
    const rows =
      i === 0
        ? curr.companies.map((r) => link(esc(r.name) + '　' + esc(r.type), 'companies/' + r.id, 'hit'))
        : i === 4
          ? curr.alerts.map((a) =>
              btn(esc(a.company) + '　' + esc(a.type) + tag(a.level), () => c.alert(a), 'hit'),
            )
          : curr.batches
              .filter((b) => b[key] != null)
              .map((b) =>
                btn(
                  esc(b.id) + '　' + esc(b.company) + '　' + fmt(b[key]) + ' 吨',
                  () => c.detail(b.id),
                  'hit',
                ),
              )
    const label = i === 0 ? '截至 ' + date : dateAt(date, 1 - span) + ' 至 ' + date
    modal(
      title + '　' + (zone || '全部辖区'),
      '<div class="bar"><small>' +
        label +
        '　共 ' +
        rows.length +
        ' 条</small>' +
        link('进入' + c.titles[page], page) +
        '</div><div>' +
        (rows.join('') || '<div class="empty">暂无数据</div>') +
        '</div>',
    )
  }
  return (
    <div className="kpis stats">
      {items.map(([text, unit, icon, , tone], i) => {
        const value = curr.values[i],
          diff = value - prior.values[i],
          digits = unit === '吨' ? 2 : 0
        const tail =
          Math.abs(diff) < 0.00001
            ? '持平'
            : (diff > 0 ? '+' : '−') + fmt(Math.abs(diff), digits) + ' ' + unit
        const style: CSSProperties & { '--series': string } = { '--series': tone }
        return (
          <button
            key={icon}
            type="button"
            className="kpi"
            aria-haspopup="dialog"
            style={style}
            onClick={() => drill(i)}
          >
            <div className="klabel">
              <Icon name={icon} />
              {text}
            </div>
            <strong>{fmt(value, digits)}</strong> {unit}
            <small>
              较{span === 1 ? '前日' : '上期'} <b>{tail}</b>
            </small>
            <MiniChart values={series.map((row) => row.values[i])} />
          </button>
        )
      })}
    </div>
  )
}
