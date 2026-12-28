import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmt } from '../../../components/operations/ui.js'
import type { Batch } from '../../supervision/api/supervision.api'
import { flowLayout, palette } from '../panorama'
import { reading, type Weight } from '../metrics'
import type { ReportResult } from '../hooks/useReport'

export function PlotTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="op-title">
      <h2>{title}</h2>
      <i />
      {children}
    </div>
  )
}

export function DayComparison({ result, field }: { result: ReportResult; field: Weight }) {
  const id = useId()
  const { history, previous, show } = result
  const series = [
    { key: 'current', name: '本期', color: palette[0], days: history },
    { key: 'prior', name: '上期', color: palette[1], days: previous },
  ]
  const [now, prior] = series.map(({ days }) => days.some((d) => d.list.some((b) => b[field] != null)))
  if (!now && !prior) return <p className="op-empty">暂无趋势数据</p>
  const values = history.map((day, i) => ({
    date: day.name.slice(5),
    current: now ? reading(day, field) : null,
    prior: prior ? reading(previous[i], field) : null,
  }))
  const tick = { fill: '#91aaba', fontSize: 11 }
  return (
    <>
      <div className="op-key">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        <span>单位 · 吨</span>
      </div>
      <div className="op-plot">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={values}
            margin={{ top: 10, left: 0, right: 17, bottom: 0 }}
            onClick={(e, event) => {
              if (history.length === 1 || e.activeTooltipIndex == null) return
              const index = Number(e.activeTooltipIndex)
              const priorPoint = event.target instanceof Element && event.target.closest('.op-prior')
              const day = priorPoint || values[index]?.current == null ? previous[index] : history[index]
              if (day) show(day)
            }}
          >
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={id + s.key} x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor={s.color} stopOpacity=".56" />
                  <stop offset="1" stopColor={s.color} stopOpacity=".035" />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="#274353" strokeDasharray="3 5" vertical={false} />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              minTickGap={8}
              tick={tick}
            />
            <YAxis width={33} axisLine={false} tickLine={false} tick={tick} tickCount={5} />
            <Tooltip
              cursor={{ stroke: '#87aabb', fill: '#a6fff709' }}
              isAnimationActive={false}
              filterNull={false}
              content={({ active, label }) => {
                const index = values.findIndex((d) => d.date === label)
                if (!active || index < 0) return null
                return (
                  <div className="op-tip">
                    {series.map((s, i) => (
                      <div key={s.key} style={{ color: s.color }}>
                        {s.name} {s.days[index].name.slice(5)}　
                        {fmt(i ? values[index].prior : values[index].current)} 吨
                      </div>
                    ))}
                  </div>
                )
              }}
            />
            {series.map((s) =>
              values.length === 1 ? (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  fill={s.color}
                  maxBarSize={42}
                  onClick={() => show(s.days[0])}
                  isAnimationActive={false}
                />
              ) : (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={s.color}
                  strokeWidth={2.2}
                  fill={`url(#${id + s.key})`}
                  dot={
                    values.length <= 14
                      ? { className: 'op-' + s.key, r: 3, fill: '#06161e', strokeWidth: 2 }
                      : false
                  }
                  activeDot={{ className: 'op-' + s.key, r: 5 }}
                  isAnimationActive={false}
                />
              ),
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

type Flow = ReturnType<typeof flowLayout>
type Link = Flow['links'][number]
type Station = Flow['left'][number]

// The strands fan out from the hubs. At mid-span their separation encodes the flow weight.
function ribbon(link: Link) {
  const { source, target, from, to, size } = link
  const edge = (fraction: number, reverse = false) => {
    const a = from + size * fraction,
      b = to + size * fraction
    const start = source.center + (a - source.center) * 0.28
    const end = target.center + (b - target.center) * 0.28
    return reverse ? `L200 ${end} C114 ${b} 86 ${a} 0 ${start}` : `M0 ${start} C86 ${a} 114 ${b} 200 ${end}`
  }
  const count = Math.max(3, Math.ceil(size / 2.25))
  const fibers = Array.from({ length: count }, (_, i) => edge(i / (count - 1))).join('')
  return {
    shape: edge(0) + edge(1, true) + 'Z',
    fibers,
    mid: edge(0.5),
    spark: edge(0.22),
    trail: edge(0.78),
  }
}

export function TransferFlow({
  rows,
  field,
  show,
}: {
  rows: Batch[]
  field: Weight
  show: ReportResult['show']
}) {
  const id = useId()
  const { left, right, links } = useMemo(() => flowLayout(rows, field), [rows, field])
  const bands = useMemo(() => links.map((link) => ({ link, ...ribbon(link) })), [links])
  const [active, setActive] = useState<Station | Link | null>(null)
  const selected = [...left, ...right, ...links].find((item) => item === active)
  const related = (l: Link) => !selected || selected === l || selected === l.source || selected === l.target
  const sum = left.reduce((s, n) => s + n.weight, 0)
  const describe = (n: Station | Link) => n.name + ' · ' + fmt(n.weight) + ' 吨 · ' + n.list.length + ' 批'
  const events = (item: Station | Link) => ({
    onPointerEnter: () => setActive(item),
    onPointerLeave: () => setActive(null),
    onFocus: () => setActive(item),
    onBlur: () => setActive(null),
    onClick: () => show(item),
  })
  const bank = (nodes: Station[], end: boolean) => (
    <div className="op-bank">
      {nodes.map((n, i) => {
        const pending = end && n.name === '未指定'
        const color = end ? (pending ? '#ffc475' : '#8ad9ff') : palette[i % palette.length]
        const lit = selected === n || links.some((l) => related(l) && (l.source === n || l.target === n))
        return (
          <button
            key={n.name}
            title={describe(n)}
            {...events(n)}
            data-dim={!!selected && !lit}
            data-pending={pending}
            style={{ '--hub': color } as CSSProperties}
          >
            <span>{n.name}</span>
            <b>
              {fmt(n.weight)}
              <small>吨</small>
            </b>
            <i className="op-hub">
              <Icon name={pending ? 'CircleHelp' : end ? 'Recycle' : 'Building2'} />
            </i>
          </button>
        )
      })}
    </div>
  )
  return (
    <>
      <PlotTitle title="批次去向">
        {selected && sum > 0 ? (
          <span className="op-flow-value">
            {selected.list.length} 批 · {fmt(selected.weight)} 吨 ·{' '}
            {((selected.weight / sum) * 100).toFixed(1)}%
          </span>
        ) : (
          <span>园区 → 处置单位</span>
        )}
      </PlotTitle>
      {!links.length ? (
        <p className="op-empty">暂无流向数据</p>
      ) : (
        <div className="op-flow-scroll">
          <div className="op-flow" style={{ '--stations': Math.max(left.length, right.length) } as CSSProperties}>
            {bank(left, false)}
            <svg
              className="op-streams"
              viewBox="0 0 200 180"
              preserveAspectRatio="none"
              aria-label="园区到处置单位的批次流向"
            >
              <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                  <stop stopColor="white" stopOpacity=".9" />
                  <stop offset=".19" stopColor="white" stopOpacity=".05" />
                  <stop offset=".56" stopColor="white" stopOpacity="0" />
                  <stop offset=".84" stopColor="white" stopOpacity=".1" />
                  <stop offset="1" stopColor="white" stopOpacity=".8" />
                </linearGradient>
              </defs>
              {bands.map(({ link: l, shape, fibers, mid, spark, trail }, i) => (
                <g
                  key={l.name}
                  className="op-link"
                  color={l.color}
                  data-dim={!related(l)}
                  data-hot={!!selected && related(l)}
                  tabIndex={0}
                  role="button"
                  aria-label={describe(l)}
                  {...events(l)}
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault()
                      show(l)
                    }
                  }}
                >
                  <title>{describe(l)}</title>
                  <path d={shape} fill="currentColor" opacity=".17" />
                  <path d={shape} fill={`url(#${id})`} opacity=".55" />
                  <path d={fibers} stroke="currentColor" strokeWidth=".75" opacity=".69" fill="none" />
                  <path d={mid} fill="none" stroke="transparent" strokeWidth="7" />
                  <g fill="none" strokeLinecap="round" pointerEvents="none">
                    <path
                      className="op-flash"
                      d={mid}
                      pathLength="100"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeDasharray="7 43"
                      style={{ animationDelay: -i * 0.43 + 's' }}
                    />
                    <path
                      className="op-flash"
                      d={mid}
                      pathLength="100"
                      stroke="white"
                      strokeWidth="1.25"
                      strokeDasharray="2 48"
                      strokeDashoffset="-5"
                      style={{ '--phase': -5, animationDelay: -i * 0.43 + 's' } as CSSProperties}
                    />
                    {l.size > 6 && (
                      <path
                        className="op-sparks"
                        d={spark + trail}
                        stroke="#e2fcff"
                        strokeWidth="1.35"
                        strokeDasharray="1 52 3 34"
                        style={{ animationDelay: -i * 0.67 + 's' }}
                      />
                    )}
                  </g>
                </g>
              ))}
            </svg>
            {bank(right, true)}
          </div>
        </div>
      )}
    </>
  )
}
