import { btn, esc, kv } from '../../../components/operations/ui.js'
import { field, note } from '../record-controls.js'
import { processSheet } from './forms.js'
import { fillOptions } from './dispatchRoutes.js'
import './dispatch-changes.css'

const view=(key,label,value)=>field(key,label,'text',value,{displayOnly:true,full:true,required:false})
const choose=(key,label,options,value)=>field(key,label,'select',value,{options,full:true})

function cancelDecision(c,r) {
  const options=fillOptions(c.data,r)
  const fields=r.cancelReasons.map((entry,i)=>view('reason'+i,entry.source+' · '+entry.time,entry.note))
  fields.push(choose('decision','核实结论',[
    {value:'continue',label:'确认取消，继续原路线'},
    ...(options.length?[{value:'fill',label:'确认取消，补位加站'}]:[]),
    {value:'reject',label:'不予取消，原站继续收运'},
  ],''))
  if (options.length) fields.push(choose('replacementId','补位候选 · 按增程和用时排序',options,''),
    field('estimatedVolume','新增站预计体积（m³）','number','',{min:0.001,step:0.001}),
    field('volumeSource','体积依据'))
  else fields.push(view('noOptions','暂无可推荐补位','未找到同时满足类别、时段、里程、核载及罐容要求的联单'))
  fields.push(note('不予取消原因'))
  const form=c.form('确认取消本次 · '+r.id,fields,({decision,...values})=>{
    const key=decision==='reject'?'declineCancel':'confirmCancel'
    return c.act(key,'dossiers',r.id,{...values,dispatchId:r.dispatchId})
  },'提交核实结果')
  function sync() {
    const {decision, estimatedVolume, replacementId,volumeSource,note}=form.elements
    for (const input of [estimatedVolume,replacementId,volumeSource,note].filter(Boolean)) {
      input.disabled=input.parentElement.hidden=decision.value!==(input===note?'reject':'fill')
    }
    if (estimatedVolume) estimatedVolume.max=options.find(o=>o.value===replacementId.value)?.remaining??''
  }
  form.addEventListener('change',sync)
  sync()
}

export function dispatchActions(c,r) {
  if (r.kind!=='pickup') return ''
  const buttons=[]
  const add=(title,handler)=>buttons.push(btn(title,handler,'compact'))
  const prompt=(action,label,fields,extra={})=>add(label,()=>c.form(label+' · '+r.id,fields,values=>{
    if (action==='reschedulePickup') {
      if (values.slotStart>=values.slotEnd) throw Error('结束时间须晚于开始时间')
      values.workSlot=values.slotStart+'–'+values.slotEnd
      delete values.slotStart
      delete values.slotEnd
    }
    return c.act(action,'dossiers',r.id,{...values,...extra})
  },label))
  const booked=view('booked','当前作业时段',r.workDay+' · '+r.workSlot)
  if (r.status==='待调度') {
    if (r.routePlan?.plate) buttons.push('<small>已编排 · '+esc(r.routePlan.plate)+' · 待下发</small>')
    if (r.adjustmentBlocked) buttons.push('<small class="ww-warn">'+esc(r.adjustmentBlocked)+'</small>')
    if (r.adjustmentType) {
      const change=r.adjustmentType==='改期'
      const items=[booked,...(change?[view('proposed','拟改作业时段',r.adjustmentDay+' · '+r.adjustmentSlot)]:[]),
        view('reason','企业说明',r.adjustmentNote)]
      buttons.push('<small>待处置企业确认'+esc(r.adjustmentType)+'</small>')
      if (c.can('处置员')) {
        prompt('confirmAdjustment','确认'+r.adjustmentType,items)
        prompt('declineAdjustment','退回调整',[...items,note('退回原因')])
      }
    } else if (c.can('企业经办人')) {
      prompt('reschedulePickup','改期收运',[booked,field('workDay','新作业日期','date',r.workDay,{min:c.today}),
        field('slotStart','作业开始','time'),field('slotEnd','作业结束','time'),note('改期原因')])
      if (!r.firstDispatchAt) prompt('terminatePickup','不再收运',[booked,note('终止原因')])
    }
  }
  if (r.status==='待转移' && r.dispatchId && !r.pumpingAt && r.verifiedAmount==null) {
    const identity={dispatchId:r.dispatchId}
    if (r.cancelReasons?.length) buttons.push('<small>取消本次待核实</small>')
    if (c.can('企业经办人') && !r.cancelReasons?.some(item=>item.source==='企业经办人'))
      prompt('cancelDispatch','申请取消本次',[booked,note('取消本站原因')],identity)
    if (c.role==='驾驶员' && !r.waitingForStop && !r.cancelReasons?.some(item=>item.source==='驾驶员'))
      prompt('reportTransport','报告无法收水',[booked,note('本站情况')],{...identity,type:'无法收水'})
    if (r.canManageTransport) {
      if (r.cancelReasons?.length) add('确认取消本次',()=>cancelDecision(c,r))
      add('改派站点',()=>processSheet(c,r,'reassignPickup','改派站点'))
    }
  }
  if (c.role==='驾驶员' && !r.factoryAt) {
    const label=r.hasNextStop?'前往下一站':'驶往处置中心'
    if (r.routeNotice) {
      const summary=[view('notice','新站序',r.routeNotice.summary)]
      const id={noticeId:r.routeNotice.id}
      prompt('ackRoute','查收新站序',summary,id)
      if (r.departurePending) prompt('ackRoute','确认新站序并'+label,summary,{...id,depart:true})
    } else if (r.departurePending) {
      prompt('departPickup',label,[view('depart','当前站',[r.plate,r.departFrom?.station||r.station||r.company].join(' · '))])
    }
  }
  const history=[...(r.adjustmentHistory||[]),...(r.routeReceipts||[])]
  if (history.length) add('调整记录',()=>c.modal('调整记录 · '+r.id,kv(history.map(a=>[
    (a.type||'查收')+' · '+a.id,[a.at||a.time,a.previousDay,a.previousSlot,a.requestedBy,a.reason,a.operator||a.driver,a.from,a.to,a.result,a.supplementFailure]
      .filter(Boolean).join(' · ')]))))
  return buttons.join('')
}
