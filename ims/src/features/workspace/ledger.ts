import type { BatchEvidence, Dataset, Row } from '../supervision/api/supervision.api'
import { stationStep } from '../shared/water/records.js'

export interface Matrix {
  version:string
  objectClass:string
  route:string
  zone:string
  hours:number
  level:string
  template:string
  transport:string
  receiver:string
  retention:string
  manifestRule:string
  grading:string
  basis:string
  effective:string
}
interface Evidence extends Partial<BatchEvidence>{
  missing:string[]
  preflight:string[]
  meterReady:boolean
  determined:boolean
  permitted:boolean
  proofAt:string
  photo:boolean
  manifestReady:boolean
}
interface Review {
  manual:boolean
  time:string
  account:string
  reason:string
  model:string
  changes:string[]
  selected:{plate:string;mins:number;order:string[]}
  recommended?:{plate:string;mins:number;order:string[]}
}
export interface Entry extends Row {
  canDispatch?: boolean
  legacyPickup?: boolean
  plate?:string
  tripNo?:string
  stopIndex?:number
  station?:string
  amount?:number
  billingAmount?:number
  collectDay?:string
  receiveDay?:string
  receiveId?:string
  disposeDay?:string
  discharge?:string
  destinationAfter?:string
  manifestNo?:string
  evidence:Evidence
  kind?:string
  company:string
  objectClass?:string
  policy?:Matrix
  site?:string
  declarationBasis?:string
  determinationBasis?:string
  certainty?:string
  permitCheck?:{expiry:string;basis:string}
  waterType?:string
  code?:string
  manifest?:string
  receipt?:string
  receiptAt?:string
  destination:string
  disposed?:number
  handover?:number
  meteringVersion?:number
  processingAt?:string
  billingId?:string
  received?:number
  collected?:number
  driverNode?:string
  pickupStage?:string
  pickupFlowVersion?:number
  verifiedType?:string
  verifiedAmount?:number
  taskRole?:string
  taskLabel?:string
  mine?:boolean
  repliedAt?:string
  collectType?:string
  receiveType?:string
  billing?:string
  readyAt?:string
  assignedAt?:string
  eligibleAt?:string
  disposedAt?:string
  billHistory?:{billingId?:string;time:string;state:string;note:string}[]
  dispatchDecision?:{reviews?:Review[]}
  observations?:{check?:{rule:string;version:string;enabled:boolean;participates:boolean;conflict:boolean;deltaT?:number|null}}[]
}
export const entries=(data:Dataset)=>data.dossiers.filter(r=>
  'evidence' in r && r.evidence && 'kind' in r && r.kind==='pickup') as Entry[]
export function pickupAction(r:Entry) {
  if(r.kind!=='pickup' || !r.mine) return
  if(r.legacyPickup && r.taskRole==='驾驶员' && ['转移中','已接收'].includes(r.status) && !r.evidence.photo) return 'upload'
  if(r.status==='处理中心确认' && r.taskRole==='处置员') return 'approve'
  if(r.status==='待调度') return 'dispatchPickup'
  if(r.status==='转移中' && r.meteringVersion && r.taskRole==='驾驶员' && r.taskLabel==='到厂打卡') return 'factoryArrival'
  if(r.status==='转移中' && r.taskRole==='处置员') return 'receive'
  if(r.status!=='待转移' || r.taskRole!=='驾驶员') return
  if(r.pickupStage==='待接单') return 'acceptPickup'
  if(r.pickupStage==='已接单') return 'arrivePickup'
  if(r.meteringVersion && r.pickupStage==='已到达') return stationStep(r).action
  if((r.pickupFlowVersion??0)>=2 && r.pickupStage==='已到达') return 'verifyPickup'
  return r.evidence.photo?'collect':'upload'
}
export const billable=(r:Entry)=>r.evidence.closed===true && r.disposed!=null
export const amount=(rows:Entry[])=>rows.reduce((sum,r)=>sum+Math.round((r.disposed??0)*1000),0)/1000
export const pending=(r:Entry)=>['处理中心确认','待调度'].includes(r.status)
export const needsCheck=(r:Entry)=>!r.evidence.determined|| (!!r.destination&&!r.evidence.permitted)
export const title=(r:Entry)=>r.waterType||r.site||r.name
export const stamp=(value?:string)=>value?Date.parse(value.replace(' ','T')+'Z'):NaN
export const hours=(r:Entry)=>r.policy?.hours
export const due=(r:Entry)=>stamp(r.disposedAt)+(hours(r)??NaN)*3600000
export const status=(r:Entry)=>billable(r)?(r.billing==='待更正'?'可重新对账':r.billing||'可发起对账'):
  r.billing==='待更正'?'已暂停 · 待更正':'暂不可结算'
export const manualReviews=(rows:Entry[])=>rows.flatMap(r=>(r.dispatchDecision?.reviews??[])
  .filter(x=>x.manual).map(x=>({row:r,review:x}))).sort((a,b)=>b.review.time.localeCompare(a.review.time))

export type Detail={id:string; label:string; result:string; ok:boolean; ref:string}
type Metric={name:string; formula:string; value:string; base:string; rows:Detail[]}
const rate=(name:string,formula:string,rows:Detail[]):Metric=>{
  const count=rows.filter(r=>r.ok).length
  return {name,formula,rows,value:rows.length?(100*count/rows.length).toFixed(1)+'%':'不适用',
    base:count+' / '+rows.length}
}
const detail=(r:Entry,ok:boolean,label:string,result:string):Detail=>({
  id:r.id, label:r.company+' · '+label, ok,result,ref:'governance/'+r.id,
})
export function measure(data:Dataset,items:Entry[],asOf:string):Metric[]{
  const files=data.companies.filter(r=>r.status==='正常').map(r=>{
    const missing=r.archiveMissing??['name','type','zone','contact','address','phone'].filter(k=>!r[k as keyof typeof r])
    const fields:Record<string,string>={name:'名称',type:'类型',zone:'辖区',contact:'联系人',address:'地址',phone:'电话'}
    return {id:r.id,label:r.name,ok:!missing.length,result:missing.length?'缺'+missing.map(k=>fields[k]).join('、'):'档案齐全',ref:'companies/'+r.id}
  })
  const measured=items.filter(r=>r.handover!=null||r.collected!=null||r.received!=null||r.disposed!=null)
  const receipts=items.filter(r=>r.disposed!=null)
  const expired=receipts.filter(r=>due(r)<=stamp(asOf))
  const minutes=(r:Entry)=>(stamp(r.assignedAt)-stamp(r.readyAt))/60000
  const timed=items.filter(r=>Number.isFinite(minutes(r))&&minutes(r)>=0)
  const values=timed.map(minutes).sort((a,b)=>a-b)
  const p=(x:number)=>values.length?values[Math.ceil(values.length*x)-1].toFixed(1):'—'
  const hits=new Map<string,Detail>()
  for(const r of items)for(const {check} of r.observations??[]){
    if(!check?.enabled||!check.participates||check.deltaT==null)continue
    const rule=check.rule+' / '+check.version
    const key=r.id+'-'+rule
    if(!hits.has(key)||check.conflict)hits.set(key,detail(r,check.conflict,rule,check.conflict?'命中':'未命中'))
  }
  return [
    rate('档案完整率','在管企业中名称、类型、辖区、地址、联系人和电话均已登记的占比。演示名册仅覆盖已建档单位。',files),
    rate('计量证据完整率','已到交接、收水或后续环节的任务中，适用计量证据完整且有效的占比。',measured.map(r=>
      detail(r,r.evidence.meterReady,title(r),r.evidence.meterReady?'有效':r.kind?'核对收水计量':'核对五源及标定'))),
    rate('联单闭环率','已到接收节点的应办任务中，联单已按适用规则确认的占比。缺单计入分母。',items.filter(r=>r.received!=null).map(r=>
      detail(r,r.evidence.manifestReady,r.manifest||r.kind&&'收水联单'||'未登记',r.evidence.manifestReady?'已闭环':'待确认'))),
    rate('凭证回传及时率','已到期任务中，首次有效回传未超过处置时间加规则时限的占比。未到期 '+receipts.filter(r=>due(r)>stamp(asOf)).length+' 批，历史时点或时限待核 '+receipts.filter(r=>!Number.isFinite(due(r))).length+' 批。',expired.map(r=>
      detail(r,stamp(r.evidence.proofAt)<=due(r),r.disposedAt+' 起 '+hours(r)+' 小时',r.evidence.proofAt||'未回传'))),
    rate('异常复核闭环率','当前全部登记工单中已复核办结的占比。未设置法定办结时限，按在册工单全量核算。',data.alerts.map(a=>
      ({id:a.id,label:a.company+' · '+a.type,ok:a.status==='已办结',result:a.status,ref:'review/'+a.id}))),
    {name:'调度时效',value:values.length?p(.5)+' 分':'不适用',base:'P95 '+p(.95)+' 分 · '+values.length+' 批',
      formula:'首次准入至首次派车或受理的分钟数，按最近秩取 P50、P95。另有 '+items.filter(r=>pending(r)&&r.readyAt&&!r.assignedAt).length+' 批待派。缺历史时间不当作零。',
      rows:timed.map(r=>detail(r,true,r.readyAt+' → '+r.assignedAt,minutes(r).toFixed(1)+' 分'))},
    rate('规则命中率','计量与账实校验中出现偏差的批次规则组合数 ÷ 已执行组合数。同批、同规则、同版本去重。命中代表待核实线索。',[...hits.values()]),
  ]
}
