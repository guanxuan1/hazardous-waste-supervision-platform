import { useMemo } from 'react'
import { ScenePicker } from './ScenePicker'
import { Icon } from '../../../components/icons/Icon'
import { useTableView } from './useTableView'
import { csv } from '../../../components/operations/download'
import { forecastBySite, nextPeriod, weeklyRecords } from '../../logistics/domain/forecast'
import { showForecast, decide, weekHistory, frequency } from '../../logistics/actions/planning'
import { editProject } from '../../registry/project-action'
import { amount, compact, total } from './screenData'
import { WorkPanel } from './LogisticsPanel'

const tons = (v) => (v == null ? '样本不足' : amount(v) + ' 吨')
const range = (r) => r.rangeT ? amount(r.rangeT.low) + '–' + amount(r.rangeT.high) + ' 吨' : '样本不足'
const percent = (n) => n == null ? '—' : Number(n.toFixed(1)) + '%'
const trendDate = (t, warning) => {
  if (warning && t?.limitPct == null) return '未启用'
  return (warning ? t?.warningDate : t?.fullDate) || (t?.dailyPct > 0 ? '28 天以外' : '待补数据')
}

function ForecastBasis({ row, model }) {
  const { inventory, levelTrend: t } = row
  if (!inventory || !t) return null
  return (
    <>
      <div className="ds-record">
        <strong>收运需求与产废核算</strong>
        <p>七日需求 {tons(row.week)} · 样本支持 {row.support}</p>
        <p>历史周折算范围 {range(row)}</p>
        <p>近 28 天库存倒算产废 {inventory.generatedT == null ? '待核对' : tons(inventory.generatedT)}</p>
        <p>{inventory.days} 天可信台账 · {inventory.reason}</p>
        <p>未来 7 天产废参考 {inventory.generatedWeekT == null ? '需连续 7 天平衡台账' : tons(inventory.generatedWeekT)}</p>
        <small>{model} · 签收量仅用于估算收运需求</small>
      </div>
      <div className="ds-record">
        <strong>液位趋势</strong>
        <p>预计达预警线 {trendDate(t, true)} · 满罐 {trendDate(t, false)}</p>
        <p>
          {t.samples.length} 天有效读数
          {t.currentPct != null && ' · 末次 ' + amount(t.currentPct) + '%'}
          {t.dailyPct != null && ' · 日增 ' + amount(t.dailyPct) + ' 个百分点'}
        </p>
        <p>{t.reason}</p>
        <small>未把液位或容积换算为吨数</small>
      </div>
    </>
  )
}

function RollingBacktest({ stats }) {
  if (!stats) return null
  return (
    <details>
      <summary>四周滚动回测 · 预测覆盖 {percent(stats.coveragePct)}</summary>
      <p>
        当前账号可见 {stats.eligible} 个点位周，可预测 {stats.predicted} 个。
        {stats.noReceipt} 个无签收，{stats.count} 个可核对。
      </p>
      {stats.count > 0 && (
        <p>
          平均绝对误差 {tons(stats.maeT)} · 平均偏差（预测减签收）{tons(stats.biasT)}
          · 落入历史范围 {percent(stats.rangeCoveragePct)}
        </p>
      )}
      {stats.weeks.map((w) => (
        <p key={w.cutoff}>
          截至 {w.until.slice(5)} · 覆盖 {percent(w.coveragePct)} · {w.count ? '偏差 ' + tons(w.biasT) : '不可核对'}
        </p>
      ))}
      <p>{stats.note}</p>
    </details>
  )
}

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
export function useForecastRows(c, zone, filters, enabled) {
  const { search, filter } = filters
  const metric = Object.hasOwn(metrics, filters.metric) ? filters.metric : ''
  const period = nextPeriod(c.today)
  const points = useMemo(
    () =>
      (enabled ? forecastBySite(c) : [])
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
    [enabled, c.data, c.forecast, zone, period],
  )
  const visible = points.filter(
    (r) =>
      (!filter || [r.basis, r.status].includes(filter)) &&
      [r.id, r.company, r.site, r.code, r.zone].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const rows = metric ? visible.filter(metrics[metric]) : visible
  const summary = [
    tons(total(visible, 'qty')),
    visible.some((r) => r.week != null) ? tons(total(visible, 'week')) : '样本不足',
    visible.filter(metrics.待补充样本).length + ' 个',
    visible.filter(metrics.已排计划).length + ' 个',
  ]
  return { rows, points, summary, period, metric, filter, search }
}

export function ForecastFilters({ c, forecastRows, setPoints, weekly: week, openSite }) {
  const { rows, points, summary, period, metric, filter, search } = forecastRows
  const change = (values) => setPoints({ metric, search, filter, ...values })
  const setSearch = (search) => change({ search })
  const setFilter = (filter) => change({ filter })
  const setMetric = (metric) => change({ metric })
  const test = c.forecast.backtest
  const groups = [...new Set(points.map((p) => (week ? p.status : p.basis)))].filter(Boolean)
  return (
    <section className="ds-panel ds-point-scope">
      <div className="ds-panel-head">
        <Icon name="ChartSpline" size={17} />
        <h2>{week ? '计划进度' : '需求分析'}</h2>
        <b>{rows.length}</b>
      </div>
      <div className="ds-scroll">
        <div className="ds-work-actions">
          <button aria-pressed={!week} onClick={() => openSite(undefined, false)}>
            需求预测
          </button>
          <button aria-pressed={week} onClick={() => openSite(undefined, true)}>
            收运周计划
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
          <select aria-label="预测依据或计划状态" value={filter} onChange={(e) => setFilter(e.target.value)}>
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

        <div className="ds-record">
          <strong>{week ? '计划状态' : '预测依据'}</strong>
          {groups.map((key) => {
            const count = rows.filter((p) => (week ? p.status : p.basis) === key).length
            return (
              <button
                key={key}
                className="ds-row"
                aria-pressed={filter === key}
                onClick={() => setFilter(filter === key ? '' : key)}
              >
                <div>
                  <span>{key}</span>
                  <b>{count} 个</b>
                </div>
                <div className="ds-load-bar">
                  <i style={{ width: (count * 100) / (rows.length || 1) + '%', background: 'var(--cyan)' }} />
                </div>
              </button>
            )
          })}
        </div>
        <RollingBacktest stats={test.rolling} />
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
      </div>
    </section>
  )
}

export function ForecastStrip({ forecastRows, weekly, openSite, view, pickView, siteId }) {
  const week = weekly
  const { rows, period } = forecastRows
  const [table, setTable] = useTableView(week ? '周计划' : '预测')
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
      '历史折算范围',
      '样本支持',
      '未来七日产废参考（吨）',
      '库存倒算产废（吨）',
      '有效台账日',
      '预计达预警线',
      '预计满罐',
      '液位依据',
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
      range(r),
      r.support,
      r.inventory?.generatedWeekT,
      r.inventory?.generatedT,
      r.inventory?.days,
      trendDate(r.levelTrend, true),
      trendDate(r.levelTrend, false),
      r.levelTrend?.reason,
    ]),
  ]
  const exportRows = () => csv((week ? '收运周计划-' : '收运需求预测-') + period, data)
  return (
    <section className="ds-board" aria-label={week ? '周计划点位' : '预测点位'}>
      <div className="ds-board-tools ds-work-actions">
        <ScenePicker view={view} pickView={pickView} />
        <button aria-pressed={table} onClick={() => setTable(!table)}>
          {table ? (week ? '计划卡' : '对比图') : '表格'}
        </button>
        <span>
          {rows.length} 个点位 · 预测 {rows.some((r) => r.week != null) ? tons(total(rows, 'week')) : '样本不足'}
        </span>
        <button className="ds-export" onClick={exportRows} disabled={!rows.length}>
          <Icon name="Download" size={14} />
          导出
        </button>
      </div>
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
                <tr key={p.id} data-selected={siteId === p.id}>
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
        <div className="ds-jobs">
          {rows.map((p) => (
            <button
              className="ds-row ds-forecast-row"
              aria-pressed={siteId === p.id}
              key={p.id}
              onClick={() => openSite(p.id, weekly)}
            >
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
          ))}
        </div>
      )}
      {!rows.length && <p className="ds-empty">当前范围没有匹配点位</p>}
    </section>
  )
}

export function ForecastWork({ c, forecastRows, weekly, siteId, openSite, openBatch, close }) {
  const { rows, period } = forecastRows
  const r = rows.find((p) => p.id === siteId)
  const priorities = rows
    .filter((p) => (weekly ? p.status === '待决定' : p.qty > 0))
    .sort((a, b) => b.level - a.level || b.qty - a.qty)
  return (
    <WorkPanel
      title={r ? '点位预测与周计划' : weekly ? '待决定点位' : '待安排点位'}
      icon="ChartSpline"
      close={close}
      footer={
        r && (
          <>
            <button onClick={() => openSite(undefined, weekly)}>全部点位</button>
            <button onClick={() => showForecast(r, c)}>测算明细</button>
            {c.can('调度员') && (
              <button className="ds-run" onClick={() => decide(c, r)}>
                {r.latest ? '重新决定' : '制定周计划'}
              </button>
            )}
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
          <ForecastBasis row={r} model={c.forecast.model} />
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
          <div className="ds-work-summary">
            <b>{priorities.length} 个点位</b>
            <span>按液位从高到低</span>
          </div>
          {priorities.map((p) => (
            <button className="ds-row" key={p.id} onClick={() => openSite(p.id, weekly)}>
              <div>
                <strong>{compact(p.company)}</strong>
                <b>{p.level}%</b>
              </div>
              <p>
                {p.site} · 待安排 {tons(p.qty)}
              </p>
              <p className="ds-suggest">{frequency(p)} →</p>
            </button>
          ))}
          {!priorities.length && <p className="ds-empty">暂无待办，可从地图下方查看点位明细</p>}
        </>
      )}
    </WorkPanel>
  )
}
