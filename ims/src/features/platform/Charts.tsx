import { useId, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Batch } from '../supervision/api/supervision.api'
import { atStage, breakdown, type Reading } from './overview'
import type { Selection } from './Records'

type Open = (selection: Selection) => void
export function Monitor({ sites, open }: { sites: Reading[]; open: Open }) {
  const [level, showLevel] = useState(true)
  const [water, showWater] = useState(true)
  const [width, setWidth] = useState(0)
  const points = sites.map((s) => ({ ...s, label: s.storage || s.name }))
  const plotWidth = Math.max(1, width - (water ? 38 : 0) - 40)
  const labelStep = Math.max(1, Math.ceil((points.length * 41) / plotWidth))
  return (
    <article className="pm-panel pm-monitor">
      <header>
        <h2>
          <Icon name="Activity" />
          产废点监测
        </h2>
        <div className="pm-keys">
          <button
            aria-pressed={water}
            onClick={() => {
              showWater(!water)
              if (water) showLevel(true)
            }}
          >
            <i />
            今日用水 (m³)
          </button>
          <button
            aria-pressed={level}
            onClick={() => {
              showLevel(!level)
              if (level) showWater(true)
            }}
          >
            <i />
            当前液位 (%)
          </button>
        </div>
      </header>
      <div className="pm-chart">
        {!points.length ? (
          <p>暂无可见点位</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={setWidth}>
            <ComposedChart
              data={points}
              margin={{ top: level ? 31 : 12, bottom: 0, right: 0, left: 0 }}
              onClick={({ activeTooltipIndex: i }) => {
                const point = i == null ? undefined : points[Number(i)]
                if (point) open({ key: 'sites', title: point.name, id: point.id })
              }}
            >
              <defs>
                <linearGradient id="pm-volume" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#bce7f7" />
                  <stop offset=".035" stopColor="var(--pm-water)" />
                  <stop offset=".55" stopColor="#407ea4" />
                  <stop offset="1" stopColor="#26648d" stopOpacity=".21" />
                </linearGradient>
                <linearGradient id="pm-level" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--pm-level)" stopOpacity=".28" />
                  <stop offset="1" stopColor="#14776e" stopOpacity="0" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="4 5" stroke="var(--at-line)" />
              <XAxis
                stroke="var(--at-muted)"
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                interval="equidistantPreserveStart"
                minTickGap={10}
              />
              <YAxis
                stroke="var(--at-muted)"
                yAxisId="water"
                width={38}
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                hide={!water}
              />
              <YAxis
                stroke="var(--at-muted)"
                yAxisId="level"
                orientation="right"
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                width={40}
                tickMargin={10}
                tickLine={false}
                axisLine={false}
                hide={!level}
              />
              <Tooltip
                isAnimationActive={false}
                cursor={{ fill: '#88fff513' }}
                content={({ active, payload }) => {
                  const site = payload?.[0]?.payload as Reading | undefined
                  return active && site ? (
                    <div className="pm-tip">
                      <b>{site.name}</b>
                      <div>{site.company}</div>
                      <span>
                        用水 {site.water ?? '—'} m³　液位 {site.level ?? '—'}%
                      </span>
                    </div>
                  ) : null
                }}
              />
              <Bar
                hide={!water}
                dataKey="water"
                yAxisId="water"
                fill="url(#pm-volume)"
                radius={[2, 2, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
              <Area
                zIndex={400}
                hide={!level}
                dataKey="level"
                yAxisId="level"
                type="monotone"
                fill="url(#pm-level)"
                stroke="var(--pm-level)"
                strokeWidth={2.6}
                label={
                  points.length <= 14
                    ? ({ x, y, value, index }) =>
                        typeof value === 'number' && Number(index) % labelStep === 0 ? (
                          <g
                            className="pm-value"
                            transform={`translate(${x},${Number(y) - 19})`}
                            pointerEvents="none"
                          >
                            <rect
                              x="-19"
                              y="-10"
                              width="38"
                              height="19"
                              rx="3"
                              fill="var(--pm-hover)"
                              stroke="#28847d"
                            />
                            <text y="4" textAnchor="middle" fill="var(--at-accent)" fontSize="11" fontWeight="600">
                              {value}%
                            </text>
                          </g>
                        ) : null
                    : false
                }
                dot={{ r: 3.8, fill: 'var(--at-panel)', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: 'var(--pm-level)' }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </article>
  )
}

export function SampleChart({ samples }: { samples: { time: string; level: number; water: number }[] }) {
  return (
    <div className="pm-samples">
      <b>液位变化 (%)</b>
      <ResponsiveContainer width="100%" height={158} minWidth={0}>
        <ComposedChart data={samples} margin={{ top: 12, right: 22 }}>
          <CartesianGrid vertical={false} strokeDasharray="4 5" stroke="var(--at-line)" />
          <XAxis
            stroke="var(--at-muted)"
            dataKey="time"
            tickFormatter={(t) => t.slice(11, 16)}
            axisLine={false}
            tickLine={false}
            minTickGap={10}
          />
          <YAxis
            stroke="var(--at-muted)"
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            axisLine={false}
            tickLine={false}
            width={38}
          />
          <Tooltip
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload
              return active && point ? (
                <div className="pm-tip">
                  {point.time}
                  <br />
                  液位 {point.level}%　用水 {point.water} m³
                </div>
              ) : null
            }}
          />
          <Area
            dataKey="level"
            stroke="var(--pm-level)"
            strokeWidth={2.5}
            fill="var(--pm-level)"
            fillOpacity={0.15}
            dot={{ r: 3, fill: 'var(--at-panel)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export function Progress({ batches, open }: { batches: Batch[]; open: Open }) {
  const id = useId().replaceAll(':', '')
  return (
    <article className="pm-panel pm-progress">
      <header>
        <h2>
          <Icon name="Gauge" />
          批次进度
        </h2>
        <small>共 {batches.length} 批</small>
      </header>
      <div className="pm-gauges">
        {(['received', 'disposed'] as const).map((stage) => {
          const count = atStage(batches, stage).length
          const ratio = batches.length ? count / batches.length : 0
          const name = stage === 'received' ? '签收' : '处置'
          const gradient = id + stage
          return (
            <button
              key={stage}
              title={`已记录${stage === 'received' ? '接收量' : '处置量'}的批次数 / 所选范围内的批次总数`}
              onClick={() => open({ key: 'batches', title: '已' + name + '批次', stage })}
            >
              <svg viewBox="0 0 180 156" aria-hidden="true" fill="none">
                <defs>
                  <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
                    <stop stopColor="var(--dial-low)" />
                    <stop offset=".85" stopColor="var(--dial-high)" />
                  </linearGradient>
                  <mask id={gradient + 'ticks'}>
                    <circle
                      cx="90"
                      cy="88"
                      r="64"
                      stroke="white"
                      strokeWidth="18"
                      pathLength="60"
                      strokeDasharray=".74 .26"
                    />
                  </mask>
                </defs>
                <g transform="rotate(135 90 88)">
                  <circle
                    cx="90"
                    cy="88"
                    r="81"
                    pathLength="100"
                    strokeDasharray="75 25"
                    stroke="var(--dial-high)"
                    opacity=".36"
                  />
                  <circle
                    cx="90"
                    cy="88"
                    r="77"
                    pathLength="100"
                    strokeDasharray=".22 1.03"
                    strokeWidth="3"
                    stroke="#71959f"
                  />
                  <g mask={'url(#' + gradient + 'ticks)'}>
                    <circle
                      cx="90"
                      cy="88"
                      r="64"
                      pathLength="100"
                      strokeDasharray="75 25"
                      strokeWidth="16"
                      stroke="#233e47"
                    />
                    <circle
                      className="pm-meter"
                      cx="90"
                      cy="88"
                      r="64"
                      pathLength="100"
                      strokeDasharray={ratio * 75 + ' 100'}
                      strokeWidth="16"
                      stroke={'url(#' + gradient + ')'}
                    />
                  </g>
                  <circle
                    cx="90"
                    cy="88"
                    r="50"
                    pathLength="100"
                    strokeDasharray="75 25"
                    stroke="var(--dial-high)"
                    opacity=".58"
                  />
                  {!!ratio && (
                    <circle
                      cx="167"
                      cy="88"
                      r="3.2"
                      transform={`rotate(${ratio * 270} 90 88)`}
                      fill="white"
                      stroke="var(--dial-high)"
                      strokeWidth="2"
                    />
                  )}
                </g>
                <text
                  x="90"
                  y="92"
                  textAnchor="middle"
                  fontSize="29"
                  fontWeight="700"
                  fill="var(--dial-high)"
                >
                  {batches.length ? (ratio * 100).toFixed(1) : '—'}
                  <tspan fontSize="16">%</tspan>
                </text>
                <text x="90" y="119" textAnchor="middle" fontSize="16" fill="var(--at-ink)">
                  {name}率
                </text>
              </svg>
              <span>
                已{name} <b>{count}</b> 批
              </span>
            </button>
          )
        })}
      </div>
    </article>
  )
}

const colors = ['var(--pm-level)', 'var(--at-warn)', 'var(--pm-water)', 'var(--at-violet)', 'var(--at-danger)', '#a3e685']
export function Mix({ batches, open }: { batches: Batch[]; open: Open }) {
  const groups = breakdown(batches, 'waste')
  const [hover, setHover] = useState('')
  const focus = groups.find((g) => g.name === hover)
  const pick = (value: string) => open({ key: 'batches', title: value, group: 'waste', value })
  let offset = 0
  return (
    <article className="pm-panel pm-mix">
      <header>
        <h2>
          <Icon name="ChartPie" />
          废物类别分布
        </h2>
        <small>按批次数统计</small>
      </header>
      {!groups.length ? (
        <p>所选周期内暂无批次</p>
      ) : (
        <div className="pm-mix-body">
          <div className="pm-ring">
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle
                cx="100"
                cy="100"
                r="96"
                fill="none"
                stroke="#52767e"
                strokeWidth="4"
                strokeDasharray="1 4.027"
              />
              <circle cx="100" cy="100" r="90" stroke="#3e7276" fill="none" strokeDasharray="32 4 3 4" />
              <circle cx="100" cy="100" r="60" stroke="#467378" fill="var(--pm-surface)" strokeDasharray="2 4" />
              <circle cx="100" cy="100" r="55" stroke="#305659" fill="none" strokeDasharray="80 6" />
              {groups.map((g, i) => {
                const start = offset
                const pct = (g.count / batches.length) * 100
                offset += pct
                const size = pct - (groups.length === 1 ? 0 : Math.min(0.7, pct * 0.15))
                return (
                  <circle
                    key={g.name}
                    cx="100"
                    cy="100"
                    r="77"
                    pathLength="100"
                    fill="none"
                    transform="rotate(-90 100 100)"
                    stroke={colors[i % colors.length]}
                    strokeDasharray={size + ' 100'}
                    strokeDashoffset={-start}
                    strokeWidth={hover === g.name ? 25 : 18}
                    opacity={!focus || focus === g ? 1 : 0.45}
                    onMouseEnter={() => setHover(g.name)}
                    onMouseLeave={() => setHover('')}
                    onClick={() => pick(g.name)}
                  />
                )
              })}
            </svg>
            <div>
              <b>{focus?.count ?? batches.length}</b>
              <small>{focus?.name ?? '批次总数'}</small>
            </div>
          </div>
          <div className="pm-slices">
            {groups.map((g, i) => (
              <button
                key={g.name}
                onClick={() => pick(g.name)}
                onMouseEnter={() => setHover(g.name)}
                onMouseLeave={() => setHover('')}
                onFocus={() => setHover(g.name)}
                onBlur={() => setHover('')}
              >
                <i style={{ background: colors[i % colors.length] }} />
                <span>{g.name}</span>
                <b>{g.count} 批</b>
                <strong>{((100 * g.count) / batches.length).toFixed(1)}%</strong>
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  )
}
