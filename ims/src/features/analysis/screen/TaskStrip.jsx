import { useState } from 'react'
import { useTableView } from './useTableView'
import { Icon } from '../../../components/icons/Icon'
import { csv } from '../../../components/operations/download'
import { stages } from '../../logistics/domain/stages'
import { PlanCheck, TaskCards } from './TaskCards'
import {
  board,
  bookings,
  scales,
  feedback,
  gallery,
  allSigned,
  driverSteps,
  activeTask,
  inArea,
  matchesStage,
} from './dispatchContext'
import { driverNext } from '../../logistics/actions/driver'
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
const areas = [board, bookings, gallery, scales, feedback, '收运需求预测', '收运周计划', '园区调度沙盘']
const next = (row) => (activeTask(row) ? driverNext(row) : '')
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
export function TaskStrip({
  c,
  records,
  openBatch,
  active,
  startPlan,
  pause,
  list,
  changeView,
  openSite,
  selected,
  setIds,
}) {
  const { area } = list
  const picks = selected.map((r) => r.id)
  const [table, showTable] = useTableView(area)
  const [query, search] = useState('')
  const [driver, setDriver] = useState('')
  const isNode = area === feedback && driverSteps.includes(list.stage)
  const [stage, setStage] = useState(isNode ? '' : list.stage)
  const [node, setNode] = useState(isNode ? list.stage : '')
  const collection = records.filter((r) => inArea(r, area))
  const statuses = stages.filter((status) => inArea({ status }, area))
  if (statuses.includes('已签收')) statuses.push(allSigned)
  statuses.push('异常')
  const key = query.trim().toLowerCase()
  const rows = collection.filter(
    (r) =>
      matchesStage(r, stage) &&
      (!driver || r.driver === driver) &&
      (!node || next(r) === node) &&
      (!key ||
        fields.some(([, k]) =>
          String(r[k] ?? '')
            .toLowerCase()
            .includes(key),
        )),
  )
  function switchArea(name) {
    if (name === '收运需求预测' || name === '收运周计划') openSite(undefined, name === '收运周计划')
    else if (name === '园区调度沙盘') startPlan()
    else changeView(name)
  }
  return (
    <section className="ds-board" aria-label="收运任务看板" onFocus={pause}>
      <div className="ds-board-tools">
        <button
          className="ds-switch"
          aria-label={table ? '切换看板' : '切换表格'}
          onClick={() => showTable(!table)}
        >
          <Icon name={table ? 'Layers' : 'Menu'} size={14} />
          {table ? (area === board ? '看板' : '卡片') : '表格'}
        </button>
        <input
          type="search"
          aria-label="搜索收运任务"
          placeholder="批次、企业、车牌或废物"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="任务范围" value={area} onChange={(e) => switchArea(e.target.value)}>
          {areas.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        {(area !== board || table || stage) && (
          <select aria-label="任务状态" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">全部状态</option>
            {statuses.map((f) => (
              <option key={f} value={f}>
                {f === '已批准' ? '待预约' : f}
              </option>
            ))}
          </select>
        )}
        {(table || area === feedback || driver) && (
          <select aria-label="筛选司机" value={driver} onChange={(e) => setDriver(e.target.value)}>
            <option value="">全部司机</option>
            {[...new Set(collection.map((r) => r.driver).filter(Boolean))].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        )}
        {area === feedback && (
          <select aria-label="下一步" value={node} onChange={(e) => setNode(e.target.value)}>
            <option value="">下一步</option>
            {driverSteps.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <span>
          {rows.length} 批{area !== board && ' · ' + amount(total(rows, 'amount')) + ' 吨'}
        </span>
        {area === bookings && c.can('企业经办人') && <a href="#approval">去申报</a>}
        {area === gallery && (
          <>
            <button
              onClick={() =>
                setIds(selected.length ? [] : rows.filter((r) => r.status === '待派车').map((r) => r.id))
              }
            >
              {selected.length ? '清空勾选' : '全选待派'}
            </button>
            <button onClick={() => startPlan()} disabled={!selected.length}>
              预演 {selected.length} 批
            </button>
          </>
        )}
        <button
          aria-label="重置任务筛选"
          title="重置任务筛选"
          onClick={() => {
            search('')
            showTable(false)
            changeView(area)
          }}
        >
          <Icon name="RefreshCw" size={14} />
        </button>
        <button
          className="ds-export"
          disabled={!rows.length}
          onClick={() => csv(area + '-' + (stage || '全部'), [header, ...rows.map(tableValues)])}
        >
          <Icon name="Download" size={14} />
          导出
        </button>
      </div>
      {table ? (
        <div className="ds-mini-table" key={area + stage}>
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
                        <>
                          <button onClick={() => openBatch(r)}>{value}</button>
                          {area === gallery && <PlanCheck row={r} picks={picks} setIds={setIds} />}
                        </>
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
      ) : area !== board ? (
        <TaskCards {...{ rows, area, c, active, openBatch, picks, setIds }} />
      ) : (
        <div className="ds-lanes">
          {columns.map((stage, i) => {
            const list = rows.filter((r) => r.status === stage)
            return (
              <section className={'ds-lane ' + colors[i]} key={stage} aria-label={stage + '任务'}>
                <button
                  className="ds-lane-head"
                  title={'查看' + stage + '明细'}
                  onClick={() => {
                    setStage(stage)
                    showTable(true)
                  }}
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
                        {r.id} · {amount(r.amount)} 吨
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
