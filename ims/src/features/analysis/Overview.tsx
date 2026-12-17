import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Icon } from '../../components/icons/Icon'
import { btn, clean, esc, fmt, link, modal, tag } from '../../components/operations/ui.js'
import type { Operations } from '../supervision/operations'
import { useWorkspace } from '../supervision/stores/workspace'
import { dateAt, summary } from './metrics'
import { mapPanel } from './collection-map.js'

export type View = { context: Operations }
export function CollectionMap({ context }: View) {
  const host = useRef<HTMLDivElement>(null)
  const scope = useWorkspace((s) => s.scope)
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    node.innerHTML = mapPanel(context, scope)
    clean()
    return () => {
      node.replaceChildren()
      clean()
    }
  }, [context, scope])
  return <div className="contents" ref={host} />
}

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
      <circle cx="95" cy={pts[pts.length - 1][1]} r="3.5" stroke="white" fill="currentColor" />
    </svg>
  )
}

export function Metrics({ context: c }: View) {
  const filter = useWorkspace((s) => s.scope)
  const scope = c.page === 'home' ? { ...filter, span: 1 } : filter
  const { zone, date, span } = scope
  const series = Array.from({ length: 7 }, (_, i) => summary(c.data, { ...scope, date: dateAt(date, i - 6) }))
  const curr = series[6],
    prior = summary(c.data, { ...scope, date: dateAt(date, -span) })
  const prefix = span === 1 ? (date === c.today ? '今日' : '当日') : '期间'
  const items = [
    ['纳管企业', '家', 'Building2', 'companies', '#277d53'],
    [prefix + '申报量', '吨', 'PackageOpen', 'batches', '#268353'],
    [prefix + '交接量', '吨', 'Truck', 'handover', '#208177'],
    [prefix + '处置量', '吨', 'Recycle', 'disposal', '#4d815b'],
    ['待核查预警', '条', 'TriangleAlert', 'alerts', '#ba561c'],
  ]
  function drill(i: number) {
    const [title, , , page] = items[i]
    const key = i === 1 ? 'amount' : i === 2 ? 'handover' : 'disposed'
    const rows =
      i === 0
        ? curr.companies.map((r) => link(esc(r.name) + '　' + esc(r.type), 'trace/' + r.id, 'hit'))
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
        const style: CSSProperties & { '--tone': string } = { '--tone': tone }
        return (
          <button key={icon} type="button" className="kpi" style={style} onClick={() => drill(i)}>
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
