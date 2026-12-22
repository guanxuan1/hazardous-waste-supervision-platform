import { useMemo, useState } from 'react'
import { useTableView } from './useTableView'
import { csv } from '../../../components/operations/download'
import { forecastBySite, nextPeriod, weeklyRecords } from '../../logistics/domain/forecast'
import { showForecast, decide, weekHistory, frequency } from '../../logistics/actions/planning'
import { editProject } from '../../registry/project-action'
import { amount, compact, total } from './screenData'
import { WorkPanel } from './LogisticsPanel'

const tons = (v) => (v == null ? '样本不足' : amount(v) + ' 吨')
function projects(c, r) {
  const versions = c.data.dossiers
    .filter((p) => p.kind === 'project' && p.source === r.id)
    .sort((a, b) => b.revision - a.revision)
  c.modal(
    '改造档案 · ' + r.site,
    versions
      .map((p) =>
        c.kv([
          ['版号', 'V' + p.revision + ' · ' + p.id],
          ['实验类型', p.experiment],
          ['投用情况', p.commissioned],
          ['收集管路', p.pipeline],
          ['包装方式', p.packaging],
          ['收集节奏', p.rhythm],
          ['负责人', p.manager],
          ['变更依据', p.note],
        ]),
      )
      .join('') || '暂无改造档案',
  )
}
const metrics = {
  待安排量: (r) => r.qty > 0,
  下周预测合计: (r) => r.week != null,
  待补充样本: (r) => r.week == null,
  已排计划: (r) => r.status === '已排计划',
}
export function ForecastWork({ c, zone, siteId, weekly, initialMetric, openSite, openBatch, close }) {
  const week = weekly
  const [table, setTable] = useTableView(week ? '周计划' : '预测')
  const [metric, setMetric] = useState(Object.hasOwn(metrics, initialMetric) ? initialMetric : '')

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const period = nextPeriod(c.today)
  const points = useMemo(
    () =>
      forecastBySite(c)
        .filter((r) => !zone || zone === r.zone)
        .map((r) => {
          const records = weeklyRecords(c.data.dossiers, r.id, period)
          return {
            ...r,
            records,
            suggestion: r.recommendation,
            latest: records[0],
            status: records[0]?.status || '待决定',
          }
        }),
    [c.data, c.forecast, zone, period],
  )
  const selected = points.find((r) => r.id === siteId)
  const test = c.forecast.backtest
  const visible = points.filter(
    (r) =>
      (!filter || [r.basis, r.status].includes(filter)) &&
      [r.id, r.company, r.site, r.code, r.zone].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const rows = metric ? visible.filter(metrics[metric]) : visible
  const summary = [
    tons(total(visible, 'qty')),
    tons(total(visible, 'week')),
    visible.filter(metrics.待补充样本).length + ' 个',
    visible.filter(metrics.已排计划).length + ' 个',
  ]
  const peak = Math.max(1, ...rows.flatMap((r) => [r.qty, r.week || 0]))
  const data = [
    [
      '点位编号',
      '园区',
      '企业',
      '点位',
      '废物代码',
      '液位%',
      '待安排量（吨）',
      '预测量（吨）',
      '依据',
      '建议频次',
      '状态',
      '决定',
      '确认节奏',
      '理由',
    ],
    ...rows.map((r) => [
      r.id,
      r.zone,
      r.company,
      r.site,
      r.code,
      r.level,
      r.qty,
      r.week,
      r.reference,
      frequency(r),
      r.status,
      r.latest?.decision,
      r.latest?.rhythm,
      r.latest?.note,
    ]),
  ]
  const exportRows = () => csv((week ? '收运周计划-' : '收运需求预测-') + period, data)
  const r = selected
  return (
    <WorkPanel
      title={r ? '点位预测与周计划' : week ? '收运周计划' : '收运需求预测'}
      icon="ChartSpline"
      close={close}
      footer={
        r ? (
          <>
            <button onClick={() => openSite(undefined, weekly)}>全部点位</button>
            <button onClick={() => showForecast(r, c)}>测算明细</button>
            {c.can('调度员') && (
              <button className="ds-run" onClick={() => decide(c, r)}>
                {r.latest ? '重新决定' : '制定周计划'}
              </button>
            )}
          </>
        ) : (
          <>
            <small>
              {rows.length} 个 · 预测{' '}
              {tons(
                total(
                  rows.filter((x) => x.week != null),
                  'week',
                ),
              )}
            </small>
            <button onClick={exportRows} disabled={!rows.length}>
              导出
            </button>
          </>
        )
      }
    >
      {r ? (
        <div key={r.id}>
          <div className="ds-record chosen">
            <div>
              <strong>{compact(r.company)}</strong>
              <em className="ds-tag aqua">{r.level}%</em>
            </div>
            <p>
              {r.site} · {r.code}
            </p>
            <p>
              待安排 {tons(r.qty)} · 未来七天 {tons(r.week)}
            </p>
            <p>
              建议 {frequency(r)} · {r.reference}
            </p>
            {c.can('企业经办人') && (
              <button onClick={() => editProject(c, r)}>{r.project ? '更新档案' : '建档'}</button>
            )}
            <button onClick={() => projects(c, r)}>
              改造档案{r.project ? ' · V' + r.project.revision : ''} →
            </button>
          </div>
          <div className="ds-record">
            <div>
              <strong>收运周计划</strong>
              <span>{r.status}</span>
            </div>
            <p>
              {period} 起七日 · {r.latest?.rhythm || r.latest?.decision || '尚未确认'}
            </p>
            <p>
              近 28 天签收 {r.own.length} 批 · {tons(total(r.own, 'received'))}
            </p>
            {r.latest && <button onClick={() => weekHistory(c, r)}>决定记录 · {r.records.length} 条</button>}
          </div>
          {r.pending.map((b) => (
            <button key={b.id} className="ds-row" onClick={() => openBatch(b)}>
              <div>
                <strong>{b.id}</strong>
                <span>{b.status} →</span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="ds-work-actions">
            <button aria-pressed={!week} onClick={() => openSite(undefined, false)}>
              需求预测
            </button>
            <button aria-pressed={week} onClick={() => openSite(undefined, true)}>
              收运周计划
            </button>
            <button aria-pressed={table} onClick={() => setTable(!table)}>
              {table ? (week ? '计划卡' : '对比图') : '表格'}
            </button>
          </div>
          <div className="ds-point-tools">
            <input
              type="search"
              placeholder="企业、点位或废物代码"
              aria-label="筛选预测点位"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="预测依据或计划状态"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">全部</option>
              {[...new Set(points.flatMap((x) => [x.basis, x.status]))].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="ds-forecast-stats">
            {Object.keys(metrics).map((m, i) => (
              <button key={m} aria-pressed={m === metric} onClick={() => setMetric(m === metric ? '' : m)}>
                {m}
                <b>{summary[i]}</b>
              </button>
            ))}
          </div>
          <p className="ds-muted">
            {period} 起七日 · {week ? '排入计划后仍需预约、派车' : '样本不足的点位不计入合计'}
          </p>
          <details>
            <summary>上周回测 · 当前账号可见范围</summary>
            <p>
              {test.count
                ? '覆盖 ' +
                  test.count +
                  ' 个点位，平均绝对误差 ' +
                  tons(test.maeT) +
                  '，周均基线误差 ' +
                  tons(test.baselineMaeT)
                : '暂无可回测点位'}
            </p>
          </details>
          {table ? (
            <div className="ds-mini-table ds-site-table">
              <table>
                <thead>
                  <tr>
                    {data[0].map((f) => (
                      <th key={f}>{f}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p, i) => (
                    <tr key={p.id}>
                      {data[i + 1].map((v, j) => (
                        <td key={j}>
                          {j === 0 ? <button onClick={() => openSite(p.id, weekly)}>{v}</button> : (v ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            rows.map((p) => (
              <button className="ds-row ds-forecast-row" key={p.id} onClick={() => openSite(p.id, weekly)}>
                <div>
                  <strong>{compact(p.company)}</strong>
                  <span>{p.status} →</span>
                </div>
                <p>
                  {p.site} · {frequency(p)}
                </p>
                {week ? (
                  <>
                    <p>
                      预测 {tons(p.week)} · {p.reference}
                    </p>
                    <p>
                      近 28 天签收 {p.own.length} 批 · {tons(total(p.own, 'received'))}
                    </p>
                    <p>确定节奏 · {p.latest?.rhythm || p.latest?.decision || '尚未确认'}</p>
                  </>
                ) : (
                  ['qty', 'week'].map((k, i) => (
                    <div key={k}>
                      <small>{i ? '预测' : '待排'}</small>
                      <div className="ds-load-bar">
                        <i
                          style={{
                            width: (100 * (p[k] || 0)) / peak + '%',
                            background: i ? 'var(--aqua)' : 'var(--blue)',
                          }}
                        />
                      </div>
                      <small>{tons(p[k])}</small>
                    </div>
                  ))
                )}
              </button>
            ))
          )}
          {!rows.length && <p className="ds-empty">当前范围没有匹配点位</p>}
        </>
      )}
    </WorkPanel>
  )
}
