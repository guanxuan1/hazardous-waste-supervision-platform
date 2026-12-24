import { useLayoutEffect, useMemo, useRef } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { csv } from '../../../components/operations/download'
import { openReceipt } from '../../logistics/actions/receipt'
import { canProcess, workflow } from '../../logistics/domain/stages'
import { declare } from '../../traceability/batch-actions'
import { DispatchKpis } from './DispatchKpis'
import { InlineOperation } from './ScreenOperations'
import { TaskDetails, TaskStatus } from './TaskDetails'
import { amount, compact, total } from './screenData'
import { isAwaitingReceipt } from './taskTiming'
import {
  exportTable,
  nextAction,
  sectionOf,
  statistics,
  taskInStage,
  taskMatches,
  taskRecords,
  taskSections,
  taskStages,
} from './taskCenterData'
import './task-center.css'

function indicators(rows, stage, today, select) {
  const count = (status) => rows.filter((r) => r.status === status).length
  return [
    [
      'ClipboardList',
      '任务总数',
      '',
      'aqua',
      '今日申报 ' + rows.filter((r) => r.date === today).length + ' 批',
    ],
    ['CalendarDays', '待预约', '已批准', 'gold'],
    ['Route', '待派车', '待派车', 'gold'],
    ['Truck', '运输中', '运输中', 'aqua', count('已派车') + ' 已派车 · ' + count('在途') + ' 在途'],
    ['PackageCheck', '待签收', '待签收', 'blue'],
    ['CheckCheck', '已完成', '已处置', 'cyan', '另有 ' + count('已签收') + ' 批已签收待处置'],
  ].map(([icon, label, key, color, note]) => {
    const items = rows.filter((row) => taskInStage(row, key))
    return {
      icon,
      label,
      value: items.length,
      unit: '批',
      color,
      active: stage === key,
      note: note || amount(total(items, 'amount')) + ' 吨申报量',
      onClick: () => select(key),
    }
  })
}

function TaskFilters({
  query,
  stage,
  company,
  time,
  abnormal,
  density,
  filter,
  patch,
  reset,
  rows,
  jobs,
  model,
  setZone,
  c,
}) {
  const companies = [...new Set(jobs.map((r) => r.company))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const status = { 待审核: '已批准', 待预约: '已批准', 已完成: '已处置' }[stage] ?? stage
  return (
    <>
      <div className="tc-head">
        <div className="tc-sections" role="group" aria-label="办理环节">
          {taskSections.map((name) => (
            <button
              key={name}
              aria-pressed={sectionOf(stage) === name}
              onClick={() => filter({ stage: stage === name ? '' : name })}
            >
              {name}
            </button>
          ))}
        </div>
        {c.can('企业经办人') && (
          <button
            onClick={() => {
              try {
                declare(c)
              } catch (error) {
                c.toast(error.message)
              }
            }}
          >
            新增申报
          </button>
        )}
        <label className="tc-search">
          <Icon name="Search" size={14} />
          <input
            type="search"
            aria-label="搜索收运任务"
            placeholder="批次 / 企业 / 车牌"
            value={query}
            onChange={(e) => filter({ query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) e.stopPropagation()
            }}
          />
        </label>
      </div>
      <div className="tc-filters">
        <select
          aria-label="任务园区"
          value={model.zone}
          onChange={(e) => {
            setZone(e.target.value)
            filter({ company: '' })
          }}
        >
          <option value="">园区 · {model.city ? '东莞全市' : '全部'}</option>
          {model.zones.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
        <select
          aria-label="任务企业"
          title={company || '全部企业'}
          value={company}
          onChange={(e) => filter({ company: e.target.value })}
        >
          <option value="">企业 · 全部</option>
          {companies.map((name) => (
            <option key={name} value={name}>
              {compact(name)}
            </option>
          ))}
        </select>
        <select aria-label="任务时间" value={time} onChange={(e) => filter({ time: e.target.value })}>
          <option value="">时间 · 全部</option>
          {['今日预约', '近7日预约', '今日申报', '近7日申报', '近14日申报', '本月申报'].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select
          aria-label="任务状态"
          value={taskStages.includes(status) ? status : ''}
          onChange={(e) => filter({ stage: e.target.value })}
        >
          <option value="">全部状态</option>
          {taskStages.map((name) => (
            <option key={name} value={name}>
              {name === '已批准' ? '待预约' : name}
            </option>
          ))}
        </select>
        <button aria-pressed={abnormal} onClick={() => filter({ abnormal: !abnormal })}>
          异常任务
        </button>
        <button title="重置任务筛选" aria-label="重置任务筛选" onClick={reset}>
          <Icon name="RefreshCw" size={14} />
        </button>
        <select
          className="tc-density"
          aria-label="行高"
          value={density}
          onChange={(e) => patch({ density: e.target.value })}
        >
          {['紧凑', '标准', '宽松'].map((name) => (
            <option key={name} value={name}>
              行高 · {name}
            </option>
          ))}
        </select>
        <button disabled={!rows.length} onClick={() => csv('收运任务', exportTable(rows))}>
          <Icon name="Download" size={14} />
          导出 CSV
        </button>
      </div>
    </>
  )
}

function BulkActions({ checked, patch, startPlan }) {
  const valid = checked.length > 0 && checked.length <= 40 && checked.every((row) => row.status === '待派车')
  return (
    <div className="tc-bulk">
      <b>已选 {checked.length} 批</b>
      <span>合计申报 {amount(total(checked, 'amount'))} 吨</span>
      {!!checked.length && (
        <button className="tc-link" onClick={() => patch({ checked: [] })}>
          清空
        </button>
      )}
      {!!checked.length && !valid && <span className="tc-warn">仅可选择 1–40 批待派车任务</span>}
      <button
        className="tc-primary"
        disabled={!valid}
        title="进入智能调度中心核对方案"
        onClick={() => startPlan(checked.map((r) => r.id))}
      >
        批量派车
      </button>
      <button disabled={!checked.length} onClick={() => csv('勾选收运任务', exportTable(checked))}>
        批量导出
      </button>
    </div>
  )
}

function TaskTable({ visible, selected, density, checked, patch, pick, next, metric, reset }) {
  const ids = new Set(checked.map((row) => row.id))
  const pageCount = visible.filter((row) => ids.has(row.id)).length
  const body = useRef(null)
  useLayoutEffect(() => {
    const container = body.current
    const active = container.querySelector('[data-selected=true]')
    if (!active) return
    const bounds = container.getBoundingClientRect()
    const rect = active.getBoundingClientRect()
    if (rect.top < bounds.top + container.querySelector('thead').clientHeight || rect.bottom > bounds.bottom)
      container.scrollTop += rect.top - bounds.top - (bounds.height - rect.height) / 2
  }, [selected?.id, density])
  function check(rows, enabled) {
    for (const row of rows) {
      if (enabled) ids.add(row.id)
      else ids.delete(row.id)
    }
    patch({ checked: [...ids] })
  }
  return (
    <div className="tc-table ds-scroll" data-density={density} ref={body}>
      <table aria-label="收运任务列表">
        <thead>
          <tr>
            <th>
              <input
                type="checkbox"
                aria-label="选择本页任务"
                disabled={!visible.length}
                ref={(el) => {
                  if (el) el.indeterminate = pageCount > 0 && pageCount < visible.length
                }}
                checked={pageCount > 0 && pageCount === visible.length}
                onChange={(e) => check(visible, e.target.checked)}
              />
            </th>
            {['批次编号', '企业', '申报量', '当前状态', '下一步', '预约时段', '接收单位', '异常标签'].map(
              (name) => (
                <th key={name}>{name}</th>
              ),
            )}
            {metric === '平均办理时长' && <th>办理时长</th>}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row.id} data-selected={row.id === selected.id} onClick={() => pick(row.id)}>
              <td onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  aria-label={'勾选 ' + row.id}
                  checked={ids.has(row.id)}
                  onChange={(e) => check([row], e.target.checked)}
                />
              </td>
              <td>
                <button className="tc-id" aria-pressed={selected.id === row.id}>
                  {row.id}
                </button>
              </td>
              <td title={row.company}>{compact(row.company)}</td>
              <td>{amount(row.amount)} 吨</td>
              <td>
                <TaskStatus row={row} />
              </td>
              <td>
                <button
                  className="tc-link"
                  onClick={(e) => {
                    e.stopPropagation()
                    next(row)
                  }}
                >
                  {nextAction(row)} <Icon name="ArrowRight" size={13} />
                </button>
              </td>
              <td title={row.slot}>{row.slot?.slice(5) || '待预约'}</td>
              <td title={row.destination}>{compact(row.destination) || '待确定'}</td>
              <td title={row.warning}>
                {row.warning ? (
                  <span
                    className="tc-tag"
                    data-tone={row.exception || row.deadline.rank === 0 ? 'red' : 'gold'}
                  >
                    {row.warning}
                  </span>
                ) : (
                  '—'
                )}
              </td>
              {metric === '平均办理时长' && <td>{row.duration.toFixed(1)} 小时</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!visible.length && (
        <p className="tc-empty">
          没有匹配的任务{' '}
          <button className="tc-link" onClick={reset}>
            清除筛选
          </button>
        </p>
      )}
    </div>
  )
}

function Pagination({ page, pages, size, total, patch }) {
  const numbers = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (i) => i === 1 || i === pages || Math.abs(i - page) <= 1,
  )
  const change = (n) => patch({ page: n, id: '', tab: '任务详情' })
  return (
    <nav className="tc-pages" aria-label="任务分页">
      <span>
        共 {total} 批 · 第 {page} / {pages} 页
      </span>
      <select
        aria-label="每页条数"
        value={size}
        onChange={(e) => patch({ size: Number(e.target.value), id: '', page: 1, tab: '任务详情' })}
      >
        {[10, 20, 50].map((n) => (
          <option key={n} value={n}>
            每页 {n} 条
          </option>
        ))}
      </select>
      <button aria-label="上一页" disabled={page === 1} onClick={() => change(page - 1)}>
        ‹
      </button>
      {numbers.map((n, i) => (
        <span key={n}>
          {n - numbers[i - 1] > 1 && '…'}
          <button aria-current={n === page ? 'page' : undefined} onClick={() => change(n)}>
            {n}
          </button>
        </span>
      ))}
      <button aria-label="下一页" disabled={page >= pages} onClick={() => change(page + 1)}>
        ›
      </button>
    </nav>
  )
}

function TaskSummary({ rows, metric, change }) {
  return (
    <div className="tc-summary" role="group" aria-label="收运统计 · 跨环节汇总">
      {Object.entries(statistics).map(([name, match]) => {
        const sample = rows.filter(match)
        const average = name === '平均办理时长'
        const value = average
          ? sample.length
            ? (sample.reduce((sum, r) => sum + r.duration, 0) / sample.length).toFixed(1)
            : '—'
          : sample.length
        return (
          <button
            key={name}
            aria-pressed={metric === name}
            title={average ? '所有环节中有实际预约和签收记录的任务，点击查看样本' : '跨环节统计 · ' + name}
            onClick={() => change(metric === name ? '' : name)}
          >
            <span>{name}</span>
            <em>{metric === name ? '清除' : average ? '样本' : '筛选'} →</em>
            <strong>
              {value} <small>{average ? '小时' : '批'}</small>
            </strong>
          </button>
        )
      })}
    </div>
  )
}

export function TaskCenter({
  snapshot,
  model,
  jobs,
  scene,
  actions,
  startPlan,
  openBatch,
  openRisk,
  setZone,
}) {
  const { c, view, pending } = actions
  const { today } = snapshot
  const state = scene.state.taskCenter || {}
  const options = {
    stage: Object.keys(state).length ? '' : '派车与执行',
    page: 1,
    size: 20,
    density: '标准',
    time: '',
    company: '',
    query: '',
    checked: [],
    tab: '任务详情',
    metric: '',
    ...state,
  }
  if (options.stage === '异常') {
    options.stage = ''
    options.abnormal = true
  }
  const { stage, density, size, metric, id, tab } = options
  const update = scene.field('taskCenter')
  const patch = (change) => update({ ...options, ...change })
  const filter = (change) => patch({ page: 1, id: '', tab: '任务详情', checked: [], metric: '', ...change })
  const select = (stage) => update({ stage, size, density })
  const reset = () => {
    setZone('')
    select('')
  }
  const records = useMemo(() => taskRecords(jobs, model.issues, today), [jobs, model.issues, today])
  // Statistics span stages, so a queue of unassigned tasks can still open receipt samples.
  const scope = records.filter((row) => taskMatches(row, options, today))
  const rows = metric
    ? scope.filter(statistics[metric])
    : scope.filter((row) => taskInStage(row, stage) && (!options.abnormal || row.exception))
  const checked = rows.filter((row) => options.checked.includes(row.id))
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const index = rows.findIndex((row) => row.id === id)
  const page = index >= 0 ? Math.floor(index / size) + 1 : Math.min(pages, options.page)
  const visible = rows.slice((page - 1) * size, page * size)
  const selected = rows[index] ?? visible[0]
  const details = useRef(null)
  function pick(id) {
    if (view?.editing || pending) return
    if (view) actions.close()
    patch({ id, tab: '任务详情' })
    if (matchMedia('(max-width:875px)').matches)
      requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'start' }))
  }
  function next(row) {
    if (row.exception) return row.alerts.length ? openRisk(row.alerts[0]) : openBatch(row)
    if (row.status === '待派车') return startPlan([row.id])
    if (row.status === '已派车' || (row.status === '在途' && !isAwaitingReceipt(row))) return openBatch(row)
    pick(row.id)
    if (row.status === '已签收') return openReceipt(row, c)
    if (isAwaitingReceipt(row) && canProcess(workflow[row.status], c, row)) return c.next('receive', row.id)
    if (row.status === '已处置' || row.status === '已批准') c.detail(row.id)
  }
  return (
    <>
      <DispatchKpis items={indicators(records, metric || options.abnormal ? null : stage, today, select)} />
      <div className="tc-center">
        <section className="tc-main" aria-label="收运任务办理" inert={pending}>
          <TaskFilters
            {...options}
            {...{ model, jobs, setZone, filter, patch, reset, rows, c }}
            abnormal={!!options.abnormal}
          />
          <BulkActions {...{ checked, patch, startPlan }} />
          <TaskTable {...{ visible, selected, density, checked, patch, pick, next, metric, reset }} />
          <Pagination {...{ page, pages, size, patch }} total={rows.length} />
          <TaskSummary
            rows={scope}
            metric={metric}
            change={(metric) => filter({ stage: '', abnormal: false, metric })}
          />
        </section>
        <aside ref={details} className="tc-aside" aria-label="收运任务详情">
          {view ? (
            <InlineOperation actions={actions} />
          ) : selected ? (
            <TaskDetails
              row={selected}
              {...{ c, today, tab, records, openBatch, openRisk, startPlan }}
              changeTab={(tab) => patch({ id: selected.id, tab })}
              showHistory={(id) => update({ id, stage: '', density, size })}
            />
          ) : (
            <p className="tc-empty">暂无可显示的任务详情</p>
          )}
        </aside>
      </div>
    </>
  )
}
