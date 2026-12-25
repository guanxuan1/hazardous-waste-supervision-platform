import { lazy, Suspense, useMemo, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { waterDetail } from '../../shared/water/detail.js'
import renderList, { traceScope } from '../trace-list.js'
import { TraceToolbar } from '../TraceToolbar'
import { TraceJourney } from '../TraceJourney'
import { TraceWater } from '../TraceWater'
import type { Order } from '../trace-stages'
import { useTraceSteps } from '../useTraceSteps'

const TraceGraph = lazy(() => import('../TraceGraph'))

export default function TraceabilityPage({ context: c }: View) {
  const list = Boolean(c.metric || c.group || c.traceList)
  const graph = 'traceability' + (c.pageId ? '/' + c.pageId : '')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [trust, setTrust] = useState('')
  const [gap, setGap] = useState('')
  const [zone, setZone] = useState('')
  const [reverse, setReverse] = useState(false)
  const [selected, select] = useState('')
  const [expanded, open] = useState<number | 'reference'>(-1)
  const [connections, setConnections] = useState(false)
  const [globe, setGlobe] = useState(true)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const {
    rows,
    focus,
    water,
    missing,
  }: {
    rows: Order[]
    focus?: { name: string }
    water: boolean
    missing: boolean
  } = useMemo(() => traceScope(c), [c])
  const missingItems = (r: Order) => [
    ...(r.trust?.layers.flatMap((l) =>
      l.items.filter((i) => i.status === '待补证' || i.status === '待接入').map((i) => i.name),
    ) || []),
    ...(r.batchPending ? ['批次编码'] : []),
  ]
  const byTrust = useMemo(() => rows.filter((r) =>
    (!trust || r.trust?.status === trust || r.trust?.layers.some((l) => l.name + ' · ' + l.status === trust)) &&
    (!gap || missingItems(r).includes(gap)),
  ), [rows, trust, gap])
  const term = query.trim().toLowerCase()
  const branches = useMemo(
    () =>
      byTrust
        .filter(
          (b) =>
            (!zone || b.zone === zone) &&
            (!status || b.status === status) &&
            [
              b.company,
              b.site,
              b.id,
              b.batchNo,
              b.manifest,
              b.receipt,
              b.plate,
              b.driver,
              b.destination,
              b.waste,
              ...Object.values(b.batchLinks || {}).flat(),
            ]
              .join(' ')
              .toLowerCase()
              .includes(term),
        )
        .map((order) => ({ order })),
    [byTrust, zone, status, term],
  )
  const branch = branches.find((b) => b.order.id === selected) ?? branches[0]
  const { steps, error } = useTraceSteps(list ? undefined : branch?.order, c)
  const active = expanded === 'reference'
    ? steps.findIndex((s) => s.short === (branch?.order.receipt?.toLowerCase() === term
      ? (water ? '凭证' : '处置') : '联单'))
    : expanded

  function choose(id = '', step = -1) {
    select(id)
    open(step)
  }
  function search(value: string) {
    setQuery(value)
    const key = value.trim().toUpperCase()
    const backward = !!key && rows.some((b) => [b.manifest, b.receipt].some((v) => v?.toUpperCase() === key))
    setReverse(backward)
    select('')
    open(backward ? 'reference' : -1)
  }
  function reset() {
    search('')
    setZone('')
    setStatus('')
    setTrust('')
    setGap('')
  }

  return (
    <div className={'tg-root' + (list ? ' tg-list' : '')}>
      <TraceToolbar
        context={c}
        water={water}
        list={list}
        toggle={() => c.go(graph + (list ? '' : '?view=list'))}
      >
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
                aria-label={water ? '辖区' : '园区'}
                value={zone}
                onChange={(e) => {
                  setZone(e.target.value)
                  choose()
                }}
              >
                <option value="">{water ? '全部辖区' : '全部园区'}</option>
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
            </div>
          </>
        )}
        <TraceWater context={c} />
        <div className="tg-filters tg-trust-filters">
          <select aria-label="可信状态" value={trust} onChange={(e) => { setTrust(e.target.value); choose() }}>
            <option value="">全部可信状态</option>
            {[...new Set(rows.map((b) => b.trust?.status).filter(Boolean))].map((s) => <option key={s}>{s}</option>)}
            <optgroup label="分层筛选">
              {[...new Set(rows.flatMap((b) => b.trust?.layers.map((l) => l.name + ' · ' + l.status) || []))]
                .map((s) => <option key={s}>{s}</option>)}
            </optgroup>
          </select>
          <select aria-label="缺失证据" value={gap} onChange={(e) => { setGap(e.target.value); choose() }}>
            <option value="">缺失证据</option>
            {[...new Set(rows.flatMap(missingItems))].map((s) => <option key={s}>{s}</option>)}
          </select>
          {(query || zone || status || trust || gap) && <button onClick={reset}>重置</button>}
          {focus && <a href="#traceability">全部订单</a>}
        </div>
      </TraceToolbar>
      {missing || (water && !rows.length) ? (
        <div className="tg-empty">
          <Icon name="Search" size={36} />
          {missing ? '当前账号未找到此批次，请核对编号或登录有权查看的账号。' : '当前账号暂无可见的废水批次'}
          {water && <a href="#water/pickup">查看收水联单</a>}
          <a href="#traceability">返回溯源图谱</a>
        </div>
      ) : list ? (
        <div className="tg-table">
          <OperationPage context={c} render={(context) => renderList(context, byTrust, water)} />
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
              <span>{focus?.name || (water ? '废水批次' : '产废批次')}</span>
              {!c.current?.account && <span className="tg-demo">演示数据</span>}
              {branches.some((b) => b.order.trust?.status === '待复核') && (
                <button className="tg-warning" aria-pressed={trust === '待复核'} onClick={() => {
                  setTrust(trust === '待复核' ? '' : '待复核')
                  choose()
                }}>
                  <i className="tg-review">!</i> 待复核 {branches.filter((b) => b.order.trust?.status === '待复核').length}
                </button>
              )}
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
                steps={steps}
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
              order={branch.order}
              steps={steps}
              error={error}
              refresh={c.reload}
              active={active}
              reverse={reverse}
              detail={() => (water ? waterDetail(c, branch.order) : c.detail(branch.order.id))}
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
