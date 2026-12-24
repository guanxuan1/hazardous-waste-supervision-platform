import { useMemo } from 'react'
import { weightScale } from '../../logistics/components/WeightComparison'
import { minutes } from '../../logistics/domain/period'
import { previewTrip } from '../../logistics/domain/tripState'
import { mapBox, points } from '../../logistics/domain/roadNetwork'
import { tripPercent } from '../../logistics/domain/routePlan'
import { driverNext } from '../../logistics/actions/driver'
import { amount, compact } from './screenData'
import { gallery, scales, feedback, bookings } from './dispatchContext'

function TimeBar({ row }) {
  const range = minutes(row.slot)
  if (!range) return <span>待预约 · 选择收运时段 →</span>
  const [from, to] = range
  return (
    <span className="ds-time-range" aria-label={row.slot}>
      <i style={{ left: from / 14.4 + '%', width: (to - from) / 14.4 + '%' }} />
    </span>
  )
}

function Weights({ row, peak }) {
  const diff = row.handover == null ? null : +(row.handover - row.amount).toFixed(3)
  return (
    <span className="ds-mass">
      <svg viewBox="0 0 50 50" aria-hidden="true">
        {[row.amount, row.handover].map((v, i) => (
          <g key={i} fill="none" strokeWidth="4">
            <circle cx="25" cy="25" r={22 - i * 6} stroke="#254253" />
            <circle
              cx="25"
              cy="25"
              r={22 - i * 6}
              stroke={i ? 'var(--aqua)' : 'var(--blue)'}
              pathLength="100"
              strokeDasharray={(100 * (v ?? 0)) / peak + ' 100'}
            />
          </g>
        ))}
      </svg>
      <span>
        交接 {amount(row.handover)} 吨 · 满圈 {peak} 吨<br />
        {diff == null ? '待称重' : '差值 ' + (diff > 0 ? '+' : '') + diff + ' 吨'} · 实收{' '}
        {amount(row.received)} 吨
      </span>
    </span>
  )
}

function MiniRoute({ row, c }) {
  const { trip, vehicle } = useMemo(() => previewTrip(row, c), [row, c.data, c.today])
  const nodes = trip.nodes.map((i) => points[i])
  const pct = tripPercent(row)
  const remaining = Math.ceil((trip.mins * (100 - pct)) / 100)
  return (
    <span className="ds-mini-route">
      <svg viewBox={mapBox(trip)} aria-hidden="true">
        <polyline
          points={nodes.join(' ')}
          fill="none"
          stroke="var(--aqua)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {[nodes[0], nodes.at(-1)].map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="1"
            stroke={i ? 'var(--gold)' : 'var(--aqua)'}
            strokeWidth="5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <span>
        {row.playback} · {trip.km.toFixed(1)} 公里 · {trip.mins} 分钟
        <br />
        {row.status === '在途'
          ? pct + '% · 预计还需 ' + remaining + ' 分钟'
          : row.plate || (vehicle ? '初筛 ' + vehicle.plate : '暂无可用车辆')}
      </span>
    </span>
  )
}

export function PlanCheck({ row: r, picks, setIds }) {
  if (r.status !== '待派车') return null
  return (
    <label title={'勾选 ' + r.id + ' 加入调度预演'}>
      <input
        type="checkbox"
        checked={picks.includes(r.id)}
        aria-label={'预演 ' + r.id}
        onChange={(e) => setIds(e.target.checked ? [...picks, r.id] : picks.filter((id) => id !== r.id))}
      />
      <span>加入预演</span>
    </label>
  )
}
export function TaskCards({ area, c, rows, active, openBatch, picks, setIds }) {
  const peak = weightScale(rows)
  if (!rows.length) return <div className="ds-empty">没有匹配任务</div>
  return (
    <div className="ds-jobs" key={area} aria-label={area}>
      {rows.map((r) => (
        <article key={r.id} data-selected={active === r.id}>
          <button onClick={() => openBatch(r)} aria-label={r.id + ' ' + r.company + ' ' + r.status}>
            <span className="ds-job-top">
              <b>{r.id}</b>
              <em>
                {r.exception ? '异常 · ' : ''}
                {r.status}
              </em>
            </span>
            <strong>{compact(r.company)}</strong>
            <span>
              {r.waste} · {area === gallery ? '收运 ' : ''}
              {amount(area === gallery ? (r.handover ?? r.amount) : r.amount)} 吨
            </span>
            {r.slot && (
              <span>
                {r.slot} {area !== gallery && r.plate}
              </span>
            )}
            {area === bookings && <TimeBar row={r} />}
            {area === scales && <Weights row={r} peak={peak} />}
            {area === gallery && <MiniRoute row={r} c={c} />}
            {area === feedback && (
              <span>
                {r.driver} · {r.driverNode || '尚未反馈'} → <b>{driverNext(r)}</b>
              </span>
            )}
            <span>→ {compact(r.destination) || '待确定接收单位'}</span>
          </button>
          {area === gallery && <PlanCheck row={r} picks={picks} setIds={setIds} />}
        </article>
      ))}
    </div>
  )
}
