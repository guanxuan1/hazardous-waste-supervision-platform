import { useState } from 'react'
import type { View } from '../supervision/operations'
import { entries, type Entry } from '../workspace/ledger'
import { groupTrips } from '../workspace/waterTotals'
import { openWaterHub } from '../shared/water/hub'
import { evidenceFile, waterReceipt } from '../workspace/regulation.js'
import { processSheet } from '../shared/water/forms.js'
import { transferSheet, startProcessing } from '../shared/water/metering.js'
import '../analysis/water-report.css'

type Delivery = Entry & {
  meteringVersion?:number
  factoryAt?:string
  processingAt?:string
  processingDraft?:unknown
  transferIssues?:string[]
  receiptDrafts?:unknown[]
}
const differences = (r:Delivery) => r.transferIssues?.length ?? 0

function action(c:View['context'],receive:boolean,r:Delivery,stops:Entry[]) {
  const operator=c.role==='处置员'
  if (receive) {
    if (r.received!=null) return '已接收'
    if (stops.some(s=>s.collected==null)) return '待全部站点交接'
    if (r.meteringVersion && !r.factoryAt) return '待到厂打卡'
    if (differences(r)) return <><p>{r.transferIssues?.join('、')}</p>
      {operator && r.mine && <button onClick={()=>transferSheet(c,r)}>复查移交清单</button>}</>
    return operator && r.mine ?
      <button onClick={()=>processSheet(c,r,'receive','确认整车接收')}>确认整车接收</button> : '待接收'
  }
  if (r.receipt) return <button onClick={()=>openWaterHub('pickup',r.id)}>{r.receipt}</button>
  if (r.meteringVersion && !r.processingAt)
    return operator ? <button onClick={()=>startProcessing(c,r)}>开始处理</button> : '待开工'
  if (!operator) return r.disposed==null?'待登记处理结果':'待回传处置凭证'
  if (r.disposed==null) return <button onClick={()=>waterReceipt(c,r)}>{r.processingDraft?'继续填写处理结果':'登记处理结果'}</button>
  return <>{!!r.meteringVersion && <button onClick={()=>waterReceipt(c,r)}>修改处理结果（第 {r.receiptDrafts?.length ?? 1} 版）</button>}
    <button onClick={()=>evidenceFile(c,r,'处置凭证')}>回传处置凭证</button></>
}

export function TripDesk({context:c}:View) {
  const receive = c.page==='receive'
  const [query, search] = useState('')
  const [all, show] = useState(c.role !== '处置员')
  const groups = groupTrips(entries(c.data).filter(r=>r.tripNo || ['转移中','已接收'].includes(r.status)))
    .filter(({record,stops})=>receive?stops.some(r=>['转移中','已接收'].includes(r.status)):record.status==='已接收')
    .filter(({id,record,stops})=>[id,record.plate,record.receiveId,record.receipt,...stops.flatMap(r=>[r.id,r.company,r.manifestNo])].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  if (receive) groups.sort((a,b)=>differences(b.record)-differences(a.record))
  const rows = groups.filter(({record})=>all || (receive ? record.received==null : !record.receipt))
  return <section className="d1-report">
    <div className="d1-tools">
      <button aria-pressed={!all} onClick={()=>show(false)}>{receive?'待接收':'待出具回执'}</button>
      <button aria-pressed={all} onClick={()=>show(true)}>全部车次</button>
      <input type="search" aria-label="搜索车次" placeholder="车次、车牌、企业或联单" value={query} onChange={e=>search(e.target.value)} />
      <span>共 {rows.length} 车次</span>
      {receive && rows.some(t=>differences(t.record)) && <strong>清单待核实 {rows.filter(t=>differences(t.record)).length} 车次，已置顶</strong>}
    </div>
    <div className="d1-table"><table>
      <thead><tr>{['车次 / 车牌','站点联单','处置企业','整车实收（吨）',receive?'接收编号':'实际处理（吨）',receive?'接收状态':'处理回执'].map(v=><th key={v}>{v}</th>)}</tr></thead>
      <tbody>{rows.map(({id,stops,record:r})=><tr key={id}>
        <td>{id}<br/>{r.plate}</td>
        <td>{stops.map(s=><div key={s.id}><button onClick={()=>openWaterHub('pickup',s.id)}>{s.id}　{s.company}</button></div>)}</td>
        <td>{r.destination}</td><td>{r.received??'—'}</td><td>{receive?r.receiveId??'—':r.disposed??'—'}</td>
        <td>{action(c,receive,r,stops)}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p role="status">当前范围暂无{all?'':receive?'待接收':'待出具回执'}车次</p>}
  </section>
}
