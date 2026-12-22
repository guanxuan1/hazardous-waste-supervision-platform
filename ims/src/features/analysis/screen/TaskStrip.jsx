import { useEffect, useMemo, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { csv } from '../../../components/operations/download'
import { stages } from '../../logistics/domain/stages'
import { trips } from '../../logistics/domain/tripState'
import { driverNext } from '../../logistics/pages/DriverPage'
import { amount, compact, total } from './screenData'

const columns = stages.slice(1)
const colors = ['gold', 'violet', 'blue', 'aqua', 'cyan']
const fields = [
  ['批次编号', 'id'],
  ['企业', 'company'],
  ['申报量（吨）', 'amount'],
  ['状态', 'status'],
  ['废物类别', 'waste'],
  ['废物代码', 'code'],
  ['预约时段', 'slot'],
  ['车牌', 'plate'],
  ['驾驶员', 'driver'],
  ['接收单位', 'destination'],
  ['交接量（吨）', 'handover'],
  ['实收量（吨）', 'received'],
  ['反馈节点', 'driverNode'],
  ['联单', 'manifest'],
  ['回执', 'receipt'],
  ['园区', 'zone'],
  ['产废点', 'site'],
]
const filters = ['全部任务', ...columns, '异常', '收运预约', '现场计量与交接', '司机任务反馈']
const running = (r) => ['已派车', '在途'].includes(r.status)
function match(row, filter) {
  switch (filter) {
    case '全部任务':
      return row.status !== '已批准'
    case '收运预约':
      return ['已批准', '待派车', '已派车'].includes(row.status)
    case '现场计量与交接':
      return columns.slice(1).includes(row.status)
    case '司机任务反馈':
      return running(row)
    case '异常':
      return row.exception
    default:
      return row.status === filter
  }
}
const next = (row) => (running(row) ? driverNext(row) : '')
function tableValues(r) {
  return [
    ...fields.map(([, key]) => r[key] ?? ''),
    next(r),
    r.handover == null ? '' : +(r.handover - r.amount).toFixed(3),
    r.received == null || r.handover == null ? '' : +(r.handover - r.received).toFixed(3),
    r.exception ? '是' : '否',
  ]
}
const header = [...fields.map(([title]) => title), '下一步', '交接减申报（吨）', '交接减实收（吨）', '异常']
export function TaskStrip({ snapshot, zone, openBatch, active, startPlan, pause, view, changeView }) {
  const [query, search] = useState('')
  const [driver, setDriver] = useState('')
  const [node, setNode] = useState('')
  const records = useMemo(
    () =>
      [...trips(snapshot, ''), ...snapshot.data.batches.filter((r) => r.status === '已批准')].filter(
        (r) => !zone || r.zone === zone,
      ),
    [snapshot, zone],
  )
  const table = !!view
  const filter = view || '全部任务'
  const key = query.trim().toLowerCase()
  const rows = records.filter(
    (r) =>
      match(r, filter) &&
      (!driver || !table || r.driver === driver) &&
      (!node || filter !== '司机任务反馈' || next(r) === node) &&
      (!key ||
        fields.some(([, k]) =>
          String(r[k] ?? '')
            .toLowerCase()
            .includes(key),
        )),
  )
  useEffect(() => {
    setNode('')
    setDriver('')
  }, [view])
  return (
    <section className="ds-board" aria-label="收运任务看板" onFocus={pause}>
      <div className="ds-board-tools">
        <button
          className="ds-switch"
          aria-label={table ? '切换看板' : '切换表格'}
          onClick={() => changeView(table ? '' : '全部任务')}
        >
          <Icon name={table ? 'Layers' : 'Menu'} size={14} />
          {table ? '看板' : '表格'}
        </button>
        <input
          type="search"
          aria-label="搜索收运任务"
          placeholder="批次、企业、车牌或废物"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="任务范围" value={filter} onChange={(e) => changeView(e.target.value)}>
          {filters.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        {table && (
          <select aria-label="筛选司机" value={driver} onChange={(e) => setDriver(e.target.value)}>
            <option value="">全部司机</option>
            {[...new Set(records.map((r) => r.driver).filter(Boolean))].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        )}
        {filter === '司机任务反馈' && (
          <select aria-label="下一步" value={node} onChange={(e) => setNode(e.target.value)}>
            <option value="">下一步</option>
            {['接单', '到达', '现场交接', '离开', '待签收'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <span>{rows.length} 批</span>
        <button
          aria-label="重置任务筛选"
          title="重置任务筛选"
          onClick={() => {
            search('')
            changeView('')
          }}
        >
          <Icon name="RefreshCw" size={14} />
        </button>
        <button
          className="ds-export"
          disabled={!rows.length}
          onClick={() => csv('收运任务-' + filter, [header, ...rows.map(tableValues)])}
        >
          <Icon name="Download" size={14} />
          导出
        </button>
      </div>
      {table ? (
        <div className="ds-mini-table" key={filter}>
          <table>
            <thead>
              <tr>
                {header.map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-selected={active === r.id}>
                  {tableValues(r).map((value, i) => (
                    <td key={i}>
                      {i === 0 ? (
                        <button onClick={() => openBatch(r)}>{value}</button>
                      ) : value === '' ? (
                        '—'
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="ds-empty">没有匹配任务</div>}
        </div>
      ) : (
        <div className="ds-lanes">
          {columns.map((stage, i) => {
            const list = rows.filter((r) => r.status === stage)
            return (
              <section className={'ds-lane ' + colors[i]} key={stage} aria-label={stage + '任务'}>
                <button
                  className="ds-lane-head"
                  title={'查看' + stage + '明细'}
                  onClick={() => changeView(stage)}
                >
                  {stage}
                  <b>{list.length}</b>
                  <small>{amount(total(list, 'amount'))} 吨</small>
                </button>
                <div className="ds-lane-items">
                  {list.map((r) => (
                    <button
                      key={r.id}
                      aria-pressed={active === r.id}
                      onClick={() => openBatch(r)}
                      title={[r.id, r.company, r.slot, r.waste, r.plate].filter(Boolean).join(' · ')}
                    >
                      <strong>{compact(r.company)}</strong>
                      <span>
                        {r.exception ? '⚠ ' : ''}
                        {r.id.slice(-3)} · {amount(r.amount)} 吨
                      </span>
                    </button>
                  ))}
                  {!list.length && <small>暂无任务</small>}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}
