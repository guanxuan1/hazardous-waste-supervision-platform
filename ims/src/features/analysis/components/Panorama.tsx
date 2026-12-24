import { memo, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { fmt } from '../../../components/operations/ui.js'
import { recorded, total } from '../metrics'
import { palette, splitRows } from '../panorama'
import type { ReportResult } from '../hooks/useReport'
import type { measures } from './Measures'
import { BatchSpectrum } from './BatchSpectrum'
import { DayComparison, PlotTitle, TransferFlow } from './PanoramaPlots'

const Tide = memo(function Tide() {
  return (
    <svg className="op-tide" viewBox="0 0 1200 450" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 52 }, (_, i) => (
        <path
          key={i}
          stroke={i % 2 ? '#329ed6' : '#32ebd4'}
          strokeWidth=".65"
          fill="none"
          opacity={0.08 + Math.abs(i - 26) / 145}
          d={`M0 ${200 + i * 2} C240 ${220 - i * 4} 360 ${440 - i * 6} 565 ${225 + i} S920 ${-60 + i * 10} 1200 ${234 - i * 1.3}`}
        />
      ))}
    </svg>
  )
})
type Props = {
  result: ReportResult
  measure: (typeof measures)[number]
  detail: (view: 'report' | 'daily' | 'companies') => void
  open: (id: string) => void
}

export function Panorama({ result, measure, detail, open }: Props) {
  const [dimension, setDimension] = useState<'waste' | 'zone'>('waste')
  const [focus, highlight] = useState('')
  const { field, label } = measure
  const rows = recorded(
    result.history.flatMap((day) => day.list),
    field,
  )
  const groups = splitRows(rows, dimension, field)
  const sum = total(rows, field)
  const ranking = result.ranking.filter((r) => r.list.some((b) => b[field] != null)).slice(0, 5)
  const peak = ranking[0]?.[field] || 1
  const percent = (v: number) => (sum ? ((100 * v) / sum).toFixed(1) + '%' : '—')
  const arrow = <Icon name="ArrowUpRight" size={15} />
  return (
    <>
      <Tide />
      <section className="op-panel op-trend">
        <PlotTitle title={label + '趋势'}>
          <button onClick={() => detail('daily')}>逐日对比 {arrow}</button>
        </PlotTitle>
        <DayComparison field={field} result={result} />
      </section>
      <section className="op-panel op-mix">
        <PlotTitle title={label + '构成'}>
          <div className="op-pick">
            <button aria-pressed={dimension === 'waste'} onClick={() => setDimension('waste')}>
              类别
            </button>
            <button aria-pressed={dimension === 'zone'} onClick={() => setDimension('zone')}>
              园区
            </button>
          </div>
        </PlotTitle>
        {!rows.length ? (
          <p className="op-empty">暂无构成数据</p>
        ) : (
          <div className="op-share">
            <div className="op-orbs" aria-hidden="true">
              {groups
                .slice(0, 4)
                .filter((g) => g.weight > 0)
                .map((g, i) => (
                  <button
                    key={g.name}
                    tabIndex={-1}
                    style={{ color: palette[i], width: 46 * Math.sqrt(g.weight / groups[0].weight) + '%' }}
                    onClick={() => result.show(g)}
                    title={g.name + ' · ' + percent(g.weight)}
                    onPointerEnter={() => highlight(g.name)}
                    onPointerLeave={() => highlight('')}
                  >
                    {g.weight >= groups[0].weight * 0.45 && percent(g.weight)}
                  </button>
                ))}
            </div>
            <div className="op-shares">
              {groups.map((g, i) => (
                <button
                  key={g.name}
                  onPointerEnter={() => highlight(g.name)}
                  onPointerLeave={() => highlight('')}
                  onFocus={() => highlight(g.name)}
                  onBlur={() => highlight('')}
                  onClick={() => result.show(g)}
                >
                  <i style={{ background: palette[i % palette.length] }} />
                  <span>{g.name}</span>
                  <strong>{fmt(g.weight)} 吨</strong>
                  <b style={{ color: palette[i % palette.length] }}>{percent(g.weight)}</b>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section className="op-center" aria-label="批次重量分布">
        <BatchSpectrum groups={groups} field={field} label={label} focus={focus} sum={sum} open={open} />
        <div className="op-caption-row">
          <span>每条射线代表一批，长度表示{label}</span>
          <button onClick={() => detail('report')}>
            <Icon name="ClipboardList" size={15} />
            数据明细
          </button>
        </div>
      </section>
      <section className="op-panel op-ranks">
        <PlotTitle title={'企业' + label + '排行'}>
          <button onClick={() => detail('companies')}>全部企业 {arrow}</button>
        </PlotTitle>
        {!ranking.length ? (
          <p className="op-empty">暂无企业记录</p>
        ) : (
          <div className="op-bars">
            {ranking.map((r, i) => (
              <button
                key={r.name}
                onClick={() => result.show({ name: r.name, list: recorded(r.list, field) })}
              >
                <b>0{i + 1}</b>
                <span>{r.name}</span>
                <strong>{fmt(r[field])} 吨</strong>
                <i>
                  <i style={{ width: (100 * r[field]) / peak + '%' }} />
                </i>
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="op-panel op-transfer">
        <TransferFlow rows={rows} field={field} show={result.show} />
      </section>
    </>
  )
}
