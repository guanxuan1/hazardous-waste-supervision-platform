import { memo, useState } from 'react'
import { fmt } from '../../../components/operations/ui.js'
import type { Batch } from '../../supervision/api/supervision.api'
import type { Weight } from '../metrics'
import { palette, type splitRows } from '../panorama'
import { WaterDrop } from './WaterDrop'

const tau = Math.PI * 2
const point = (a: number, r: number) =>
  [Math.sin(a) * r, -Math.cos(a) * r].map((n) => +n.toFixed(2)).join(',')
const arc = (a: number, b: number, r: number) =>
  `M${point(a, r)} A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${point(b, r)}`
const lattice = Array.from(
  { length: 360 },
  (_, i) => `M${point((i * tau) / 360, 275)}L${point((i * tau) / 360, i % 15 ? (i % 5 ? 279 : 284) : 290)}`,
).join('')

const Grid = memo(function Grid() {
  return (
    <g fill="none" stroke="#649ab9" aria-hidden="true">
      {[121, 132, 166, 200, 234, 267, 291].map((r, i) => (
        <circle
          key={r}
          r={r}
          opacity={i === 1 ? 0.48 : 0.27}
          strokeDasharray={i === 2 || i === 4 ? '2 5' : undefined}
        />
      ))}
      <path stroke="#8fbdcd" opacity=".55" d={lattice} />
      <circle
        r="116"
        stroke="#52ede4"
        opacity=".65"
        strokeWidth="2"
        strokeDasharray="10 6 1 6 1 6 1 6 20 234"
        className="op-orbit"
      />
      <circle r="127" opacity=".9" strokeDasharray="1 4" strokeWidth="3" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 30})`}>
          <path d="M0 -137V-268" opacity=".27" strokeDasharray="3 6" />
          <circle cy="-291" r="2" fill="#76c3da" />
        </g>
      ))}
    </g>
  )
})

type Props = {
  groups: ReturnType<typeof splitRows>
  field: Weight
  label: string
  sum: number
  focus: string
  open: (id: string) => void
}
type RayProps = Pick<Props, 'field' | 'label' | 'open'> & {
  b: Batch
  a: number
  r: number
  color: string
  index: number
  count: number
  hot: boolean
  faded: boolean
  set: (row: Batch | null) => void
}

// Keep the surrounding rays intact as the pointer moves between batches.
const Ray = memo(function Ray({
  b,
  a,
  r,
  color,
  index,
  count,
  hot,
  faded,
  set,
  field,
  label,
  open,
}: RayProps) {
  const step = tau / count
  const w = Math.min(step * 0.32, 0.074)
  const half = Math.min(step * 0.5, Math.PI - 0.01)
  return (
    <g
      transform={`rotate(${(a * 360) / tau})`}
      fill={color}
      opacity={faded ? 0.16 : 1}
      className="op-ray"
      onPointerEnter={() => set(b)}
      onPointerLeave={() => set(null)}
      onFocus={() => set(b)}
      onBlur={() => set(null)}
      tabIndex={index === 0 ? 0 : -1}
      role="button"
      aria-label={b.id + ' ' + b.company + ' ' + label + fmt(b[field]) + ' 吨'}
      onClick={() => open(b.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open(b.id)
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          const next = (index + (e.key === 'ArrowRight' ? 1 : -1) + count) % count
          e.currentTarget.ownerSVGElement?.querySelectorAll<SVGGElement>('.op-ray')[next].focus()
        }
      }}
    >
      <path
        d={arc(-w, w, r) + ' L' + point(w, 137) + ' ' + point(-w, 137) + 'Z'}
        opacity={hot ? 0.38 : 0.105}
      />
      <path
        d={[-1, -0.5, 0.5, 1].map((k) => 'M' + point(k * w, 137) + 'L' + point(k * w, r)).join('')}
        stroke={color}
        strokeWidth=".68"
        opacity=".57"
      />
      <path d={arc(-w, w, 137 + (r - 137) * 0.65)} fill="none" stroke={color} opacity=".8" />
      <path stroke={color} strokeWidth={hot ? 3 : 1.65} d={`M0 -137 V-${r}`} />
      <path stroke={color} opacity=".6" d={`M0 -${r} V-267`} strokeDasharray="1 4" />
      <circle cy={-r} r={hot ? 14 : 10} opacity=".19" />
      <circle cy={-r} r={hot ? 6 : 3.7} stroke={hot ? 'white' : color} strokeWidth="1.2" />
      <circle cy={-r} r="1.35" fill="white" />
      <circle cy="-141" r="2.1" />
      <path
        fill="transparent"
        d={
          arc(-half, half, 270) +
          ' L' +
          point(half, 130) +
          ` A130 130 0 ${half > Math.PI / 2 ? 1 : 0} 0 ` +
          point(-half, 130) +
          'Z'
        }
      />
    </g>
  )
})

export function BatchSpectrum({ groups, field, label, sum, focus, open }: Props) {
  const [hover, set] = useState<Batch | null>(null)
  const rows = groups.flatMap((g, i) =>
    g.list.map((b) => ({ b, group: g.name, color: palette[i % palette.length] })),
  )
  const step = tau / Math.max(1, rows.length)
  const peak = rows.reduce((n, { b }) => Math.max(n, b[field]!), 0.001)
  const marks = rows.map(({ b, ...rest }, i) => ({
    ...rest,
    b,
    a: step * (i + 0.5),
    radius: 137 + (123 * b[field]!) / peak,
  }))
  const selected = marks.find((m) => m.b === hover)
  const highlight = groups.find((g) => g.name === focus)
  let start = 0
  return (
    <div className="op-sun">
      <svg
        viewBox="-302 -302 604 604"
        className="op-spectrum"
        aria-label={label + '批次分布'}
        onPointerLeave={() => set(null)}
      >
        <Grid />
        {groups.map((g, i) => {
          const a = start
          start += step * g.list.length
          const gap = Math.min(step * 0.12, 0.014)
          const color = palette[i % palette.length]
          return (
            <g key={g.name} stroke={color} fill="none">
              <path d={arc(a + gap, start - gap, 134)} strokeWidth="4" />
              <path d={arc(a + gap, start - gap, 271)} strokeWidth="2" opacity=".77" />
              <path d={arc(a + gap, start - gap, 275)} strokeDasharray="1 3" strokeWidth="6" opacity=".5" />
            </g>
          )
        })}
        {marks.length > 2 && (
          <polygon
            points={marks.map((m) => point(m.a, m.radius)).join(' ')}
            stroke="#90f7ff"
            opacity=".28"
            fill="none"
          />
        )}
        {marks.map(({ b, group, a, radius, color }, index) => (
          <Ray
            key={b.id}
            b={b}
            a={a}
            r={radius}
            color={color}
            index={index}
            count={marks.length}
            hot={selected?.b === b}
            faded={!!highlight && focus !== group}
            set={set}
            field={field}
            label={label}
            open={open}
          />
        ))}
      </svg>
      <div className="op-core">
        <WaterDrop />
        {selected ? (
          <>
            <span style={{ color: selected.color }}>{selected.b.id}</span>
            <strong>{fmt(selected.b[field])}</strong>
            <span>{label} · 吨</span>
            <span>{selected.b.company}</span>
            <span>{selected.b.waste}</span>
          </>
        ) : (
          <>
            <span>{highlight?.name || label} · 吨</span>
            <strong>{rows.length ? fmt(highlight?.weight ?? sum) : '—'}</strong>
            <span>{rows.length ? (highlight?.list.length ?? rows.length) + ' 批次' : '暂无记录'}</span>
          </>
        )}
      </div>
    </div>
  )
}
