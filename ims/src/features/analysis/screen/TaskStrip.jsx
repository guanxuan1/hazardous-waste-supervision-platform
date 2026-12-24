import { declare } from '../../traceability/batch-actions'
import { ScenePicker } from './ScenePicker'
import { taskList } from './useDispatchScene'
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
const colors = ['cyan', 'aqua', 'blue', 'violet', 'gold']
const phaseIcons = ['ClipboardList', 'Truck', 'Navigation', 'FileCheck2', 'Recycle']
const fields = [
  ['批次编号', 'id'],
  ['企业', 'company'],
  ['申报量（吨）', 'amount'],
  ['状态', 'status'],
  ['废物类别', 'waste'],
  ['废物代码', 'code'],
  ['预约时段', 'slot'],
  ['车牌', 'plate'],
  ['运输车次', 'tripId'],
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
export function filterTasks(records, { area, query, stage, driver, node }) {
  const collection = records.filter((r) => inArea(r, area))
  const statuses = stages.filter((status) => inArea({ status }, area))
  if (statuses.includes('已签收')) statuses.push(allSigned)
  if (area === scales) statuses.push('待签收')
  statuses.push('异常')
  const key = query.trim().toLowerCase()
  const matching = collection.filter(
    (r) =>
      (!driver || r.driver === driver) &&
      (!key ||
        fields.some(([, k]) =>
          String(r[k] ?? '')
            .toLowerCase()
            .includes(key),
        )),
  )
  const rows = matching.filter((r) => matchesStage(r, stage) && (!node || next(r) === node))
  return { rows, collection, matching, statuses }
}

export function TaskStrip({
  c,
  taskFilter,
  openBatch,
  active,
  startPlan,
  pause,
  list,
  setList,
  view,
  pickView,
  selected,
  setIds,
}) {
  const { area, query, stage, driver, node } = list
  const { rows, collection, statuses } = taskFilter
  const picks = selected.map((r) => r.id)
  const [table, showTable] = useTableView(area)
  function filter(values) {
    setList({ ...list, ...values })
  }
  return (
    <section className="ds-board" aria-label="收运任务看板" onFocus={pause}>
      <div className="ds-board-tools">
        <strong className="dc-board-title">
          <Icon name="Layers" size={16} />
          收运进度
        </strong>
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
          onChange={(e) => filter({ query: e.target.value })}
        />
        <ScenePicker view={view} pickView={pickView} />
        {(area !== board || table || stage) && (
          <select aria-label="任务状态" value={stage} onChange={(e) => filter({ stage: e.target.value })}>
            <option value="">全部状态</option>
            {statuses.map((f) => (
              <option key={f} value={f}>
                {f === '已批准' ? '待预约' : f}
              </option>
            ))}
          </select>
        )}
        {(table || area === feedback || driver) && (
          <select aria-label="筛选司机" value={driver} onChange={(e) => filter({ driver: e.target.value })}>
            <option value="">全部司机</option>
            {[...new Set(collection.map((r) => r.driver).filter(Boolean))].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        )}
        {area === feedback && (
          <select aria-label="下一步" value={node} onChange={(e) => filter({ node: e.target.value })}>
            <option value="">下一步</option>
            {driverSteps.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <span>
          {rows.length} 批{area !== board && ' · ' + amount(total(rows, 'amount')) + ' 吨'}
        </span>
        {area === bookings && c.can('企业经办人') && (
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
            setList(taskList(area))
            showTable(false)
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
                  title={
                    stage +
                    ' · ' +
                    list.length +
                    ' 批 · 申报 ' +
                    amount(total(list, 'amount')) +
                    ' 吨，查看明细'
                  }
                  onClick={() => {
                    filter({ stage })
                    showTable(true)
                  }}
                >
                  <span className="dc-stage-icon">
                    <Icon name={phaseIcons[i]} />
                  </span>
                  <span className="dc-stage-label">
                    {stage} <b>{list.length}</b>
                  </span>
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
