import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { waterDetail } from '../../shared/water/detail.js'
import renderList from '../trace-list.js'
import { TraceToolbar } from '../TraceToolbar'
import { TraceJourney } from '../TraceJourney'
import { stages } from '../trace-stages'
import { matches, references, sameTrip, traceOrders } from '../water-trace'
import { canVisit } from '../../../router/audience'

const TraceGraph = lazy(() => import('../TraceGraph'))

export default function TraceabilityPage({ context: c }: View) {
  const list = c.traceList
  const resetGraph = useRef<() => void>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [zone, setZone] = useState('')
  const [reverse, setReverse] = useState(false)
  const [selected, select] = useState('')
  const [expanded, open] = useState(-1)
  const [connections, setConnections] = useState(false)
  const [globe, setGlobe] = useState(true)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const rows = useMemo(() => traceOrders(c.data, c.role, c.demoJurisdiction), [c.data, c.role, c.demoJurisdiction])
  const ref = c.pageId === 'water' ? '' : c.pageId
  const first = ref ? rows.find(r => r.id === ref) || rows.find(r => references(r).includes(ref)) : undefined
  const missing = !!ref && !first
  const term = query.trim()
  const filtered = useMemo(() => missing ? [] :
    rows.filter(b => (!zone || b.zone === zone) && (!status || b.status === status) && matches(b, term)),
    [missing, rows, zone, status, term])
  const branches = useMemo(() => filtered.map(order => ({ order })), [filtered])
  const target = selected || (term ? '' : first?.id)
  const order = filtered.find(b => b.id === target) ?? filtered[0]
  const graph = 'traceability' + (c.pageId ? '/' + c.pageId : '')
  const steps = useMemo(() => order ? stages(order, c.data, []) : [], [order, c.data])
  const peers = order ? sameTrip(rows, order) : []
  const canOpenManifest = canVisit(c.current ?? c.role, 'water/manifest')

  function choose(id = '', step = -1) {
    select(id)
    open(step)
  }

  function search(value: string) {
    setQuery(value)
    const key = value.trim().toLowerCase()
    const result = key ? rows.find(b => references(b).some(v => v.toLowerCase() === key)) : undefined
    const receipt = result?.receipt?.toLowerCase() === key
    const trip = result?.tripNo?.toLowerCase() === key
    const receive = result?.receiveId?.toLowerCase() === key
    setReverse(!!(receipt || trip || receive))
    const short = receipt ? '凭证' : trip ? '车次' : receive ? '接收' : '联单'
    choose(result?.id, result ? stages(result, c.data, []).findIndex(s => s.short === short) : -1)
  }

  function reset() {
    search('')
    setZone('')
    setStatus('')
  }

  return (
    <div className={'tg-root' + (list ? ' tg-list' : '')}>
      <TraceToolbar list={list} toggle={() => c.go(graph + (list ? '' : '?view=list'))}
        rows={filtered} selected={order?.id} choose={id => { resetGraph.current?.(); choose(id) }}
        globe={globe} setGlobe={value => { resetGraph.current?.(); setGlobe(value) }}
        connections={connections} toggleConnections={() => setConnections(on => !on)}>
        {!list && !missing && (
          <>
            <label className="tg-search">
              <Icon name="Search" size={17} />
              <input type="search" placeholder="联单、批次、车次、企业、车牌或回执"
                aria-label="搜索溯源订单" value={query} onChange={e => search(e.target.value)} />
            </label>
            <div className="tg-filters">
              {!c.demoJurisdiction && (
                <select aria-label="辖区" value={zone} onChange={e => { setZone(e.target.value); choose() }}>
                  <option value="">全部辖区</option>
                  {[...new Set(rows.map(b => b.zone))].map(z => <option key={z}>{z}</option>)}
                </select>
              )}
              <select aria-label="状态" value={status} onChange={e => { setStatus(e.target.value); choose() }}>
                <option value="">全部状态</option>
                {[...new Set(rows.map(b => b.status))].map(s => <option key={s}>{s}</option>)}
              </select>
              {(query || zone || status) && <button onClick={reset}>重置</button>}
            </div>
          </>
        )}
      </TraceToolbar>
      {missing || !rows.length ? (
        <div className="tg-empty">
          <Icon name="Search" size={36} />
          {missing ? '当前账号未找到这张联单，请核对编号和查看权限。' : '当前账号暂无可见的收水联单'}
          {canOpenManifest && <a href="#water/manifest">查看收水联单</a>}
          {missing && <a href="#traceability">返回溯源球</a>}
        </div>
      ) : list ? (
        <div className="tg-table">
          <OperationPage context={c} render={context => renderList(context, filtered)} />
        </div>
      ) : !order ? (
        <div className="tg-empty">
          <Icon name="Search" size={36} />
          暂无匹配的联单
          <button onClick={reset}>清除筛选</button>
        </div>
      ) : (
        <div className="tg-layout">
          <div className="tg-map" data-playing={playing}>
            <Suspense fallback={<div className="tg-empty">正在加载图谱…</div>}>
              <TraceGraph ref={resetGraph} globe={globe} playing={playing} toggle={() => setPlaying(p => !p)}
                reverse={reverse} connections={connections} key={branches.map(b => b.order.id).join(',')}
                branches={branches} steps={steps} active={expanded} selected={order.id} choose={choose} />
            </Suspense>
          </div>
          <div className="tg-panel">
            <TraceJourney key={order.id} order={order} steps={steps} active={expanded} reverse={reverse}
              peers={peers}
              detail={() => waterDetail(c, order)}
              flip={() => { setReverse(!reverse); open(-1) }}
              open={i => open(expanded === i ? -1 : i)}
              choosePeer={id => { reset(); setReverse(reverse); choose(id, expanded) }} />
          </div>
        </div>
      )}
    </div>
  )
}
