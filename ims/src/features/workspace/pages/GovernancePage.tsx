import { startProcessing } from '../../shared/water/metering.js'
import { isManifest } from '../../shared/water/records.js'
import BillingQueue from '../BillingQueue'
import { useState } from 'react'
import { canVisit } from '../../../router/audience'
import { openWaterHub } from '../../shared/water/hub'
import type { Operations, View } from '../../supervision/operations'
import { csv } from '../../../components/operations/download.js'
import { billable, entries, title, type Entry } from '../ledger'
import { billingOpinion, waterReceipt, reconcile, evidenceFile } from '../regulation.js'
import { manifestKey, manifests, tonnes } from '../waterTotals'
import '../governance.css'

const filters:Record<string,[string,(r:Entry)=>boolean]> = {
  gate:['联单证据',()=>true],
  bills:['全部',r=>r.received!=null||!!r.billing],
  eligible:['可发起',r=>billable(r)&&(!r.billing||r.billing==='待更正')],
  confirm:['待企业确认',r=>r.billing==='待企业确认'],
  adjust:['对账待核实',r=>r.billing==='对账待核实'],
  paid:['已对账',r=>r.billing==='已确认'],
}
function billingLabel(r:Entry) {
  if (r.billing === '已确认') return '已对账'
  if (r.billing) return r.billing
  return billable(r) ? '可发起对账' : r.taskLabel || r.status
}
function Actions({c,r}:{c:Operations;r:Entry}) {
  const operator=c.role==='处置员'
  const producer=c.role==='企业经办人'
  return <nav>
    <button onClick={()=>openWaterHub('pickup',r.id)}>查看原单</button>
    {operator && r.mine && r.received!=null && !r.receipt && (r.meteringVersion && !r.processingAt ?
      <button onClick={()=>startProcessing(c,r)}>开始处理</button> : r.disposed==null ?
      <button onClick={()=>waterReceipt(c,r)}>登记处理结果</button>:
      <button onClick={()=>evidenceFile(c,r,'处置凭证')}>回传处置凭证</button>)}
    {operator && r.receipt && !r.evidence.proofAt && <button onClick={()=>evidenceFile(c,r,'处置凭证')}>回传处置凭证</button>}
    {billable(r) && r.billing==='待企业确认' && producer && <>
      <button onClick={()=>reconcile(c,r)}>确认对账</button>
      <button onClick={()=>billingOpinion(c,r)}>提出对账异议</button>
    </>}
    {operator && r.billing==='对账待核实' && <button onClick={()=>billingOpinion(c,r)}>核实对账异议</button>}
    {operator && filters.eligible[1](r) && <button onClick={()=>reconcile(c,r)}>发起对账</button>}
  </nav>
}
export function Task({r,c,focus}:{r:Entry;c:Operations;focus:boolean}) {
  const alerts=c.data.alerts.filter(a=>'source' in a&&a.source===r.id)
  const quantity=r.collected
  const state=billingLabel(r)
  return <details className="gov-task" open={focus||undefined}>
    <summary>
      <span><b>{manifestKey(r)}</b><small>{r.legacyPickup && !r.receipt && '历史补录 · '}{r.company} · {title(r)}</small></span>
      <span>{quantity==null?'待现场核量':quantity+' 吨'}<small>{r.station || '本站实测收运量'}</small></span>
      <span>{state}<small>{r.receipt||r.destination}</small></span>
    </summary>
    <div className="gov-body">
      <Actions r={r} c={c}/>
      {r.tripNo && <p>车次　{r.tripNo}　{r.plate}　{r.stopIndex && '第 '+r.stopIndex+' 站'}</p>}
      <p>接收单位　{r.destination}　{r.receiveId}</p>
      {r.collected!=null&&<p>本站实测收运量　{r.collected} 吨　{r.evidence.photo?'已上传交接影像':'待补交接影像'}</p>}
      {r.receipt&&<p>处理回执　{r.receipt}　{r.disposeDay}　{r.destinationAfter}</p>}
      {r.received!=null && r.evidence.missing.length>0 && <p>待核对　{r.evidence.missing.join('、')}</p>}
      {canVisit(c.current??c.role,'alerts')&&alerts.map(a=><button key={a.id} onClick={()=>c.alert(a)}>{a.id} · {a.name} · {a.status}</button>)}
      {r.billHistory?.map((x,i)=><p key={i}>{x.billingId}　{x.time}　{x.state}{x.note && ' · '+x.note}</p>)}
    </div>
  </details>
}
export default function GovernancePage({context:c}:View) {
  const [search,set]=useState('')
  const [page,turn]=useState(0)
  const id=c.pageId || 'gate'
  const items=manifests(entries(c.data).filter(isManifest))
  if(!Object.hasOwn(filters,id)){
    const r=items.find(t=>t.id===id)
    return <section className="gov ledger">{r?<Task key={r.id} r={r} c={c} focus/>:<p role="status">当前范围暂无匹配的联单。</p>}</section>
  }
  const query=search.trim().toLowerCase()
  const matched=items.filter(r=>[r.id,r.manifestNo,r.company,r.destination,r.tripNo,r.receiveId,r.receipt,r.waterType,r.plate,r.station].join(' ').toLowerCase().includes(query))
  const rows=matched.filter(filters[id][1]).sort((a,b)=>Number(!!a.legacyPickup)-Number(!!b.legacyPickup))
  const pages=Math.max(1,Math.ceil(rows.length/12))
  const index=Math.min(page,pages-1)
  return <section className="gov ledger">
    {id!=='gate'&&<nav aria-label="对账状态">{['bills','eligible','confirm','adjust','paid'].map(k=>
      <a key={k} href={'#governance/'+k} aria-current={id===k?'page':undefined}>{filters[k][0]} {matched.filter(filters[k][1]).length}</a>)}</nav>}
    <div className="gov-bar">
      <input aria-label="搜索联单" type="search" placeholder="联单、车次、企业或回执" value={search} onChange={e=>{set(e.target.value);turn(0)}}/>
      <span>共 {rows.length} 单　本站实测合计 {tonnes(rows,'collected')} 吨</span>
      <button disabled={!rows.length} onClick={()=>csv('收水联单',[['联单号','企业','废水类别','车次号','本站实测收运量（吨）','处理回执','当前办理状态'],
        ...rows.map(r=>[manifestKey(r),r.company,r.waterType,r.tripNo,r.collected,r.receipt,billingLabel(r)])])}>导出</button>
    </div>
    {id!=='gate' && <BillingQueue key={id+'-'+c.role+'-'+query} c={c} rows={rows}/>}
    {rows.length?rows.slice(index*12,index*12+12).map(r=><Task key={r.id} r={r} c={c} focus={false}/>):<p role="status">当前范围暂无匹配的联单。</p>}
    {pages>1 && <nav><button disabled={!index} onClick={()=>turn(index-1)}>上一页</button>{index+1} / {pages}
      <button disabled={index+1>=pages} onClick={()=>turn(index+1)}>下一页</button></nav>}
  </section>
}
