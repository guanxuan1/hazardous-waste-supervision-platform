import {useState} from 'react'
import {canVisit} from '../../../router/audience'
import {openWaterHub} from '../../shared/water/hub'
import {processSheet} from '../../shared/water/forms.js'
import type {Operations, View} from '../../supervision/operations'
import {csv} from '../../../components/operations/ui.js'
import {traceModel} from '../../traceability/trace-model.js'
import {amount,billable,entries,manualReviews,measure,needsCheck,pending,pickupAction,status,title,type Entry,type Matrix} from '../ledger'
import {classify,permit,publish,columns,waterReceipt,reconcile,evidenceFile} from '../regulation.js'
import '../governance.css'

const tabs=[['gate','准入与补证'],['matrix','分类矩阵'],['bills','运营对账'],['decisions','改派复盘'],['metrics','七项指标']]
const url=(id:string)=>'#governance/'+id
const filters:Record<string,[string,(r:Entry)=>boolean]>={
  gate:['全部任务',()=>true],check:['待补判与资质',needsCheck],
  blocked:['暂停派车',r=>pending(r)&&!!r.evidence.preflight.length],
  ready:['可进入排程',r=>pending(r)&&!r.evidence.preflight.length],
  open:['处置待闭环',r=>r.disposed!=null&&!billable(r)],
  bills:['全部已处置',r=>r.disposed!=null||!!r.billing],
  eligible:['有效运营清单',billable],confirm:['待企业确认',r=>r.billing==='待企业确认'],
  paid:['已对账',r=>r.billing==='已确认'],adjust:['待更正',r=>r.billing==='待更正']
}
function Policy({p}:{p:Matrix}){
  return <dl>{Object.entries(columns).map(([k,label])=><div key={k}><dt>{label}</dt><dd>{String(p[k as keyof Matrix])}</dd></div>)}
    <div><dt>差异等级 / 回传时限</dt><dd>{p.level} · {p.hours} 小时</dd></div>
    <div><dt>生效日 / 依据</dt><dd>{p.effective} · {p.basis}</dd></div>
  </dl>
}
function MatrixPanel({context:c}:View){
  return <>
    <p>按辖区、来源与核定路径匹配，优先采用辖区最新生效版本。判定后保留当时规则。模板和要求用于办理指引，差异等级及时限参与计算，留存期限待核时不会自动删除数据。</p>
    <div className="gov-policies">{[...(c.matrix??[])].reverse().map(p=>
      <article key={[p.zone,p.version,p.objectClass,p.route].join('-')}>
        <small>{p.zone}　{p.version}</small>
        <h3>{p.objectClass}{p.route!==p.objectClass?' → '+p.route:''}</h3>
        <Policy p={p}/>
        {c.can('运维员')&& <button onClick={()=>publish(c,p)}>基于此版发布</button>}
      </article>)}</div></>
}
function Performance({items,c}:{items:Entry[];c:Operations}){
  const [index,select]=useState(0)
  const metrics=measure(c.data,items,c.asOf??'')
  const m=metrics[index]
  return <>
    <p>当前授权范围的累计数据 · 快照时间 {c.asOf?.replace('T',' ')}。设备、许可及联单为本机登记或模拟。选择指标核对原始清单。</p>
    <div className="gov-kpis">{metrics.map((metric,i)=>
      <button key={metric.name} aria-pressed={i===index} onClick={()=>select(i)}>
      {metric.name}<strong>{metric.value}</strong><small>{metric.base}</small></button>)}</div>
    <div className="gov-bar"><h3>{m.name}</h3><button disabled={!m.rows.length} onClick={()=>csv(m.name,[['编号','核对依据','结果'],...m.rows.map(r=>[r.id,r.label,r.result])])}>导出指标明细</button></div>
    <p>{m.formula}</p>
    {!m.rows.length?<p>暂无符合口径的记录</p>:m.rows.map((r,i)=><div className="gov-line" key={i}>
      <a href={'#'+r.ref}>{r.id}</a><span>{r.label}</span><strong data-warn={!r.ok}>{r.result}</strong>
    </div>)}
  </>
}
function Reviews({items}:{items:Entry[]}){
  const reviews=manualReviews(items)
  return <><p>共 {reviews.length} 次人工调整。保留原建议、最终选择和操作理由，未登记的实际结果不作推断。</p>
    {reviews.map(({row:r,review:v},i)=><article key={i}>
      <div className="gov-bar"><a href={url(r.id)}>{r.id}　{r.company}</a><small>{v.time} · {v.account} · {v.model}</small></div>
      <h3>{v.changes.join('、')}　{v.reason}</h3>
      <p>推荐　{v.recommended?[v.recommended.plate,v.recommended.order.join(' → '),v.recommended.mins+' 分钟'].join(' · '):'无可用默认方案'}</p>
      <p>采用　{[v.selected.plate,v.selected.order.join(' → '),v.selected.mins+' 分钟'].join(' · ')}</p>
      <small>{r.status} · {r.evidence.openCases} 项未结 · {status(r)}</small>
    </article>)}</>
}
function Actions({c,r}:{c:Operations;r:Entry}){
  const e=r.evidence
  const water=r.kind==='pickup'
  const step=pickupAction(r)
  const photo=water
    ? r.status==='待转移'&&r.pickupStage ? step==='upload' : ['待转移','转移中','已接收'].includes(r.status)
    : r.driverNode==='到达'||r.handover!=null
  return <nav>
    {water?<button onClick={()=>openWaterHub('pickup',r.id)}>收水联单</button>:<><button onClick={()=>c.detail(r.id)}>办理记录</button>
      <button onClick={()=>traceModel(c,r.id).catch(err=>c.toast(err.message))}>补录计量与确认</button></>}
    {step&&step!=='upload'&&r.taskLabel&&
      <button onClick={()=>processSheet(c,r,step,r.taskLabel)}>{r.taskLabel}</button>}
    {e.determined && c.can('企业经办人','审批员','核查员')&&<button onClick={()=>c.form('转待定性暂存/核查 · '+r.id,
      [{key:'note',type:'textarea',label:'争议或重新鉴别依据',required:true,hint:'提交后暂停常规派车和对账，保留原判定与在途记录。'}],
      (v:Record<string,unknown>)=>c.act('dispute',water?'dossiers':'batches',r.id,v),'转核查')}>提出属性争议</button>}
    {!e.determined && c.can('审批员')&&<button onClick={()=>classify(c,r)}>核查定性</button>}
    {e.determined&&r.destination&&!e.permitted&&c.can('审批员')&&<button onClick={()=>permit(c,r)}>核验资质</button>}
    {photo&&!e.photo&&
      c.can('驾驶员','企业经办人','处置员')&&<button onClick={()=>evidenceFile(c,r,'现场影像')}>上传现场影像</button>}
    {water&&r.received!=null&&!r.receipt&&c.can('处置员')&&<button onClick={()=>waterReceipt(c,r)}>登记处理回执</button>}
    {r.receipt&&!e.proofAt&&c.can('处置员')&&<button onClick={()=>evidenceFile(c,r,'处置凭证')}>回传处置凭证</button>}
    {billable(r)&&r.billing!=='已确认'&&(r.billing==='待企业确认'?c.can('企业经办人'):c.can('处置员'))&&
      <button onClick={()=>reconcile(c,r)}>{r.billing==='待企业确认'?'确认对账':'发起对账'}</button>}
    {!water&&r.status==='待派车'&&!e.preflight.length&&c.can('调度员')&&<a href={'#dispatch/'+r.id}>进入派车</a>}
  </nav>
}
export function Task({r,c,focus}:{r:Entry;c:Operations;focus:boolean}){
  const water = r.kind === 'pickup'
  const e=r.evidence
  const alerts=c.data.alerts.filter(a=>a.batch===r.id||('source' in a&&a.source===r.id))
  const reasons=r.disposed!=null?e.missing:e.preflight
  return <details className="gov-task" open={focus||undefined}>
    <summary><span><b>{r.id}</b><small>{r.company} · {title(r)}</small></span>
      <span>{r.objectClass||'历史待补判'}<small>{r.status}　{r.disposed!=null?r.disposed+' 吨':''}</small></span>
      <span data-warn={!!reasons.length}>{r.disposed!=null||r.billing?status(r):!e.determined?'待定性暂存/核查':reasons.length?'待补证':'当前准入项已齐'}
        <small>{reasons.join('、')||r.policy?.version}</small></span>
    </summary>
    <div className="gov-body">
      <Actions r={r} c={c}/>
      <p>下一步　{!e.determined?'审批员核对定性依据':r.destination&&!e.permitted?'审批员核验接收资质':
       pending(r)&&e.preflight.length?'按缺项补充监测记录或复核工单':r.disposed!=null?billable(r)?r.billing==='已确认'?'对账已完成':r.billing==='待企业确认'?'产废企业核对数量':'处置企业发起对账':'按全程待核清单补证或复核':
       water?r.taskLabel||'进入收水联单办理':'进入办理记录核对下一环节'}</p>
      {water&&r.verifiedAmount!=null&&<p>现场核验　{r.verifiedType} · {r.verifiedAmount} 吨</p>}
      {water&&<p>收运　{r.collected==null?r.pickupStage||'待收水':(r.collectType||r.waterType)+' · '+r.collected+' 吨'}　
        接收　{r.received==null?'待接收':(r.receiveType||r.waterType)+' · '+r.received+' 吨'}</p>}
      <p>申报　{r.declarationBasis||r.certainty||'历史资料待核'}　判定　{r.determinationBasis||'待核查'}</p>
      <p>接收　{r.destination||'待预约'}　{r.permitCheck?r.permitCheck.basis+' · 有效至 '+r.permitCheck.expiry:'待核验资质'}</p>
      <p>影像　{e.photo?'已上传':'缺件'}　联单　{r.manifest||r.kind&&r.id||'待关联'}　回执　{r.receipt||'待回传'}　{e.proofAt}</p>
      <p>全程待核　{e.missing.join('、')||'已闭环'}　{r.eligibleAt}</p>
      {canVisit(c.current??c.role,'alerts')&&alerts.map(a=><button key={a.id} onClick={()=>c.alert(a)}>{a.id} · {a.name} · {a.status}</button>)}
      {canVisit(c.current??c.role,'governance/bills')&&r.billHistory?.map((x,i)=><p key={i}>{x.time}　{x.state} · {x.note}</p>)}
      {r.policy&&<details><summary>当时适用规则 · {r.policy.version}</summary><Policy p={r.policy}/></details>}
    </div>
  </details>
}
function Ledger({c,items,tab}:{c:Operations;items:Entry[];tab:string}){
  const [search,set]=useState('')
  const id=c.pageId||'gate'
  const focus=!Object.hasOwn(filters,id)
  const query=search.trim().toLowerCase()
  const rows=items.filter(r=>(focus?r.id===id:filters[id][1](r))&&
    [r.id,r.company,r.manifest,r.receipt,r.objectClass,r.waterType,r.site].join(' ').toLowerCase().includes(query))
    .sort((a,b)=>Number(b.status==='待定性暂存/核查')-Number(a.status==='待定性暂存/核查'))
  const valid=rows.filter(billable)
  if(focus)return rows.length?<Task r={rows[0]} c={c} focus/>:<p role="status">当前范围暂无匹配任务。</p>
  return <>
    <nav>{(tab==='bills'?['bills','eligible','confirm','paid','adjust','open']:['gate','check','blocked','ready','open'])
      .filter(k=>canVisit(c.current??c.role,'governance/'+k)).map(k=>
      <a key={k} href={url(k)} aria-current={id===k?'page':undefined}>{filters[k][0]} {items.filter(filters[k][1]).length}</a>)}</nav>
    <div className="gov-bar">
      <input aria-label="搜索任务" type="search" placeholder="编号、企业、分类或回执" value={search} onChange={e=>set(e.target.value)}/>
      <span>筛选 {rows.length} 笔　有效运营 {valid.length} 笔 / {amount(valid).toFixed(3)} 吨</span>
      <button disabled={!valid.length} onClick={()=>csv('有效运营及对账',[['批次或联单','企业','分类','规则','处置量（吨）','回执','闭环时间','对账状态'],
        ...valid.map(r=>[r.id,r.company,r.objectClass,r.policy?.version,r.disposed,r.receipt,r.eligibleAt,status(r)])])}>导出有效清单</button>
    </div>
    <p>{tab==='bills'?'仅纳入适用证据齐全、凭证已回传且异常复核办结的记录。双方确认数量，不触发付款。':'点击记录办理。历史资料须补判。派车只检查当前应有资料，完整清单含后续环节。'}</p>
    {rows.length?rows.map(r=><Task key={r.id} r={r} c={c} focus={focus}/>):<p role="status">当前范围暂无匹配任务。</p>}
  </>
}
export default function GovernancePage({context:c}:View){
  const items=entries(c.data)
  const tab=['matrix','metrics','decisions'].includes(c.pageId)?c.pageId:['bills','eligible','confirm','paid','adjust'].includes(c.pageId)?'bills':'gate'
  const org=c.can('运维员','调度员','审批员')
  const available=tabs.filter(([k])=>(k!=='decisions'||org)&&canVisit(c.current??c.role,'governance/'+k))
  return <section className="gov ledger">
    <div className="gov-bar">{available.length>0&&<nav aria-label="分类与闭环">{available.map(([k,label])=>
      <a key={k} aria-current={tab===k?'page':undefined} href={url(k)}>{label}</a>)}</nav>}<a href="#workbench">返回工作台</a></div>
    {tab==='matrix'?<MatrixPanel context={c}/>:tab==='metrics'?<Performance c={c} items={items}/>:tab==='decisions'?
      org?<Reviews items={items}/>:<p>请使用授权运营岗位查看调度复盘。</p>:<Ledger key={c.pageId} c={c} items={items} tab={tab}/>}
  </section>
}
