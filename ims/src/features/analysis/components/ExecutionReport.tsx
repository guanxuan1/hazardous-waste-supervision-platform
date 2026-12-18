import { useState } from 'react'
import type { View } from '../../supervision/operations'
import { fmt, csv } from '../../../components/operations/ui.js'
import { Icon } from '../../../components/icons/Icon'
import { type ReportItem, total } from '../metrics'
import { forecastBySite } from '../../logistics/domain/forecast.js'

export function ExecutionReport({ context: c, history }: View & { history: ReportItem[] }) {
  const [byTruck, choose] = useState(true)
  const batches = history.flatMap((day) => day.list)
  const alerts = history.flatMap((day) => day.issues)
  const forecasts = forecastBySite(c.data, c.today)
  const assigned = batches.filter((r) => (byTruck ? r.plate : r.site))
  const key = (r: (typeof batches)[number]) => (byTruck ? r.plate : r.company + ' · ' + r.site)
  const groups = Array.from(new Set(assigned.map(key)), (name) => {
    const rows = assigned.filter((r) => key(r) === name)
    const first = rows[0]
    const point = forecasts.find((f) => f.company === first.company && f.site === first.site)
    const vehicle = c.data.vehicles.find((v) => Reflect.get(v, 'plate') === first.plate)
    const capacity = vehicle && Reflect.get(vehicle, 'capacity')
    const load = rows
      .filter((r) => r.status === '已派车' || r.status === '在途')
      .reduce((n, r) => n + (r.handover ?? r.amount), 0)
    const issues = alerts.filter((a) => rows.some((r) => Reflect.get(a, 'batch') === r.id))
    const received = rows.filter((r) => r.received != null)
    const frequency = point?.frequency ? point.frequency + ' 车次 / 周' : point?.project?.rhythm || '待核对'
    return {
      name,
      rows,
      issues,
      received,
      weight: total(received, 'received'),
      signal: byTruck
        ? fmt(load) + ' / ' + fmt(capacity) + ' 吨'
        : frequency + ' · ' + (point?.basis ?? '无预测'),
    }
  }).sort((a, b) => b.rows.length - a.rows.length)
  const title = byTruck ? '车辆执行情况' : '点位收运情况'
  const signal = byTruck ? '所选未签收任务配载 / 当前核载' : '当前建议频次与依据'
  return (
    <section className="panel stack">
      <div className="bar">
        <div className="view-heading">
          <h2>{title}</h2>
          <div className="view-switch">
            {[true, false].map((mode) => (
              <button
                type="button"
                key={String(mode)}
                aria-pressed={mode === byTruck}
                onClick={() => choose(mode)}
              >
                {mode ? '按车辆' : '按点位'}
              </button>
            ))}
          </div>
        </div>
        <button
          className="btn"
          onClick={() =>
            csv(title, [
              [byTruck ? '车牌' : '点位', '批次数', '已签收批次', '签收量 (吨)', '关联预警', signal],
              ...groups.map((g) => [
                g.name,
                g.rows.length,
                g.received.length,
                fmt(g.weight),
                g.issues.length,
                g.signal,
              ]),
            ])
          }
        >
          <Icon name="Download" />
          导出执行情况
        </button>
      </div>
      <small>
        按所选辖区及申报期汇总，预警只计期间生成且关联所选批次的工单。
        {byTruck
          ? '配载只统计选中范围内已派车和在途批次。'
          : '建议频次取业务日最新预测，签收批次按实际签收记录计数。'}
      </small>
      <div className="execution-summary">
        {groups.map((g) => (
          <details key={g.name}>
            <summary>
              <strong>{g.name}</strong>
              <span>
                {g.rows.length} 批 · 已签收 {g.received.length} 批 · {fmt(g.weight)} 吨
              </span>
              <span>{g.issues.length} 条预警</span>
              <small>
                {signal}　{g.signal}
              </small>
            </summary>
            <div className="flex">
              {g.rows.map((b) => (
                <button className="btn compact" key={b.id} onClick={() => c.detail(b.id)}>
                  {b.id} · {b.status}
                </button>
              ))}
              {g.issues.map((a) => (
                <button key={a.id} className="btn compact" onClick={() => c.alert(a)}>
                  {a.id} · {a.type}
                </button>
              ))}
            </div>
          </details>
        ))}
        {!groups.length && <div className="empty">当前范围暂无记录</div>}
      </div>
    </section>
  )
}
