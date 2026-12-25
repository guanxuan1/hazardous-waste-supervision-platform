import { lazy, Suspense, useMemo, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { batchScope } from '../batch-table.js'
import renderList from '../trace-list.js'
import { TraceJourney } from '../TraceJourney'
import { TraceWater } from '../TraceWater'
import { stages, type Order } from '../trace-stages'
import '../trace-graph.css'

const TraceGraph = lazy(() => import('../TraceGraph'))

export default function TraceabilityPage({ context: c }: View) {
  const [list, setList] = useState(Boolean(c.metric || c.group))
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [zone, setZone] = useState('')
  const [reverse, setReverse] = useState(false)
  const [selected, select] = useState('')
  const [active, open] = useState(-1)
  const [connections, setConnections] = useState(false)
  const [globe, setGlobe] = useState(true)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const { rows, focus }: { rows: Order[]; focus?: { name: string } } = useMemo(() => batchScope(c), [c])
  const term = query.trim().toLowerCase()
  const branches = useMemo(
    () =>
      rows
        .filter(
          (b) =>
            (!zone || b.zone === zone) &&
            (!status || b.status === status) &&
            [b.company, b.site, b.id, b.manifest, b.receipt, b.plate, b.driver, b.destination, b.waste]
              .join(' ')
              .toLowerCase()
              .includes(term),
        )
        .map((order) => ({ order, steps: stages(order, c.data) })),
    [rows, zone, status, term, c.data],
  )
  const branch = branches.find((b) => b.order.id === selected) ?? branches[0]

  function choose(id = '', step = -1) {
    select(id)
    open(step)
  }
  function search(value: string) {
    setQuery(value)
    const key = value.trim().toUpperCase()
    const backward = !!key && rows.some((b) => [b.manifest, b.receipt].some((v) => v?.toUpperCase() === key))
    setReverse(backward)
    choose('', backward ? 9 : -1)
  }
  function reset() {
    search('')
    setZone('')
    setStatus('')
  }

  return (
    <div className={'tg-root' + (list ? ' tg-list' : '')}>
      <div className="tg-tools">
        <div className="tg-title">
          <Icon name="ScanLine" size={24} />
          {list ? '批次列表' : '溯源图谱'}
        </div>
        {!list && (
          <>
            <label className="tg-search">
              <Icon name="Search" size={17} />
              <input
                type="search"
                placeholder="搜索批次、企业、车牌、联单或回执"
                aria-label="搜索溯源订单"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="tg-filters">
              <select
                aria-label="园区"
                value={zone}
                onChange={(e) => {
                  setZone(e.target.value)
                  choose()
                }}
              >
                <option value="">全部园区</option>
                {[...new Set(rows.map((b) => b.zone))].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
              <select
                aria-label="状态"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  choose()
                }}
              >
                <option value="">全部状态</option>
                {[...new Set(rows.map((b) => b.status))].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              {(query || zone || status) && <button onClick={reset}>重置</button>}
              {focus && <a href="#traceability">全部订单</a>}
            </div>
          </>
        )}
        <TraceWater context={c} />
        <div className="tg-actions">
          <button title="刷新" onClick={() => void c.reload()}>
            <Icon name="RefreshCw" size={16} />
          </button>
          <button onClick={() => setList(!list)}>
            <Icon name={list ? 'ScanLine' : 'ClipboardList'} size={16} />
            {list ? '溯源图谱' : '批次列表'}
          </button>
        </div>
      </div>
      {list ? (
        <div className="tg-table">
          <OperationPage
            context={c}
            render={(context) =>
              renderList(context, (id: string) => {
                reset()
                choose(id)
                setList(false)
                window.scrollTo(0, 0)
              })
            }
          />
        </div>
      ) : !branch ? (
        <div className="tg-empty">
          <Icon name="Search" size={36} />
          暂无匹配的订单
          {focus ? <a href="#traceability">显示全部订单</a> : <button onClick={reset}>清除筛选</button>}
        </div>
      ) : (
        <div className="tg-layout">
          <div className="tg-map" data-playing={playing}>
            <div className="tg-legend">
              <span className="tg-counter">
                <strong>{branches.length}</strong> 单
              </span>
              <span>{focus?.name || '产废批次'}</span>
              {!c.current?.account && <span className="tg-demo">演示数据</span>}
              {branches.length > 1 && (
                <button
                  className="tg-shared"
                  aria-pressed={connections}
                  title="切换同一产废企业和同一接收单位的连线"
                  onClick={() => setConnections(!connections)}
                >
                  关联连线
                </button>
              )}
            </div>
            <Suspense fallback={<div className="tg-empty">正在加载图谱…</div>}>
              <TraceGraph
                globe={globe}
                setGlobe={setGlobe}
                playing={playing}
                toggle={() => setPlaying((p) => !p)}
                reverse={reverse}
                connections={connections}
                key={branches.map((b) => b.order.id).join(',')}
                branches={branches}
                active={active}
                selected={branch.order.id}
                choose={choose}
              />
            </Suspense>
          </div>
          <div className="tg-panel">
            <TraceJourney
              key={branch.order.id}
              data={c.data}
              demo={!c.current?.account}
              branch={branch}
              active={active}
              reverse={reverse}
              detail={() => c.detail(branch.order.id)}
              flip={() => {
                setReverse(!reverse)
                open(-1)
              }}
              open={(i) => open(active === i ? -1 : i)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
