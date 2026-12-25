import { useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { delta, fmt } from '../../components/operations/ui.js'
import { canVisit } from '../../router/audience'
import { stages } from '../logistics/domain/stages.js'
import type { View } from '../supervision/operations'

const weights = [['申报', 'amount'], ['交接', 'handover'], ['签收', 'received'], ['处置', 'disposed']] as const
const distribution = [
  ['待审批', 'approval?metric=待审批'],
  ['待派车', 'cockpit/screen?view=routes&metric=待派车'],
  ['已派车', 'cockpit/screen?view=handover&metric=已派车'],
  ['在途', 'cockpit/screen?view=tracking'],
  ['已签收', 'disposal'],
] as const

export function BatchOverview({ context: c }: View) {
  const actor = c.current ?? c.role
  const allowed = (path: string) => canVisit(actor, path)
  const { alerts, batches } = c.data
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState(c.pageId)
  const query = search.trim().toLowerCase()
  const matches = batches.filter(b =>
    [b.id, b.company, b.site, b.manifest, b.receipt].some(value => (value ?? '').toLowerCase().includes(query)),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  const batch = matches.find(row => row.id === selection) ?? matches[0]
  const gap = batch ? delta(batch) : null
  const issues = batch && alerts.filter(a => a.batch === batch.id)
  const canFollow = batch && stages.slice(1).includes(batch.status)
  const dispatch = 'cockpit/screen' + (canFollow ? '?id=' + encodeURIComponent(batch.id) : '')
  const trace = batch ? 'trace/' + batch.id : 'traceability'
  return (
    <section className="wb-batch" aria-label="批次追溯与计量">
      <header>
        <h2>危废批次 <b>{batches.length}</b></h2>
        <label className="wb-search">
          <Icon name="Search" size={16} />
          <input type="search" aria-label="查询批次" value={search} placeholder="企业、点位、批次、联单或回执"
            onChange={e => setSearch(e.target.value)} />
        </label>
        <select aria-label="选择记录" value={batch?.id ?? ''} disabled={!batch}
          onChange={e => setSelection(e.target.value)}>
          {!batch && <option value="">{query ? '没有匹配的批次' : '暂无可见批次'}</option>}
          {matches.map(row => <option key={row.id} value={row.id}>{row.id} · {row.company}</option>)}
        </select>
        {allowed(trace) && <a href={'#' + trace}>打开批次追踪 <Icon name="ArrowUpRight" size={15}/></a>}
      </header>
      {batch ? <>
        <div className="wb-readings">
          <div className="wb-current">
            <strong>{batch.id}</strong><span>{batch.status}</span>
            <small>{[batch.company, batch.site].filter(Boolean).join(' · ')}</small>
          </div>
          {weights.map(([name, field]) => {
            const value = batch[field]
            return <div key={field}>
              <small>{name}</small><strong>{value == null ? '待登记' : fmt(value) + ' 吨'}</strong>
            </div>
          })}
          <div data-warn={!!gap}>
            <small>交接 − 签收</small>
            <strong>{gap == null ? '待计量' : fmt(gap) + ' 吨'}</strong>
          </div>
        </div>
        <div className="wb-evidence">
          <span>电子联单　{batch.manifest || '未登记'}</span>
          <span>处置回执　{batch.receipt || '未登记'}</span>
          <button onClick={() => c.detail(batch.id)}>证据与单据</button>
          {allowed('governance/' + batch.id) && <a href={'#governance/' + batch.id}>核对闭环</a>}
          {allowed('review') && issues.map(a =>
            <button key={a.id} onClick={() => c.alert(a)}>{a.id} · {a.status}</button>)}
          {allowed(dispatch) && <a href={'#' + dispatch}>{canFollow ? '打开本批次调度' : '进入调度大屏'}</a>}
        </div>
      </> : <div className="wb-blank" role="status">
        {query ? <>没有匹配的批次。<button onClick={() => setSearch('')}>清除筛选</button></>
          : <>暂无可见危废批次。{c.role === '企业经办人' && allowed('approval') && <a href="#approval">产废申报 →</a>}</>}
      </div>}
      <nav aria-label="全部可见批次分布">
        {distribution.map(([stage, target]) => {
          const total = batches.filter(b => b.status === stage).length
          return allowed(target) ? <a key={stage} href={'#' + target}>{stage} <b>{total}</b></a>
            : <span key={stage}>{stage} <b>{total}</b></span>
        })}
        {allowed('cockpit/screen?view=tasks') && <a href="#cockpit/screen?view=tasks">任务看板</a>}
        {allowed('cross') && <a href="#cross">计量校验台</a>}
        {allowed('review/open') && <a href="#review/open">未办结工单 <b>{alerts.filter(a => a.status !== '已办结').length}</b></a>}
      </nav>
    </section>
  )
}
