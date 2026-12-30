import type { Entry } from '../workspace/ledger'

type Adjustment = {
  id:string; type:string; day?:string; at:string; tripNo?:string; operator?:string; reason?:string; result?:string
}
type Task = Entry & {
  dispatchId?:string; workSlot?:string; workDay?:string; arrivalDay?:string; arrivedAt?:string
  factoryAt?:string; factoryDay?:string; toFactoryAt?:string; adjustmentHistory?:Adjustment[]
}

export interface DispatchFilter {
  rows:Task[]; query:string; month:string; today:string; asOf?:string
}

const from = (value:string) => Date.parse(value.replace(' ','T')+'Z')
const endTime = (slot:string) => slot==='上午'?'12:00':slot==='下午'||slot==='全天'?'23:59':slot.slice(-5)
const ratio=(n:number,d:number)=>d?Math.round(n*1000/d)/10+'%':'—'

export function dispatchMetrics({rows,month,today,asOf,query}:DispatchFilter) {
  const inMonth=(day?:string)=>!month || !!day?.startsWith(month)
  const now=today+' '+(asOf?.slice(11,16)||'23:59')
  const term=query.trim().toLowerCase()
  const matches=rows.filter(r=>!term||[r.id,r.manifestNo,r.tripNo,r.plate,r.receiveId,r.receipt,r.company,r.destination,r.station,r.waterType]
    .join(' ').toLowerCase().includes(term))
  const effective=new Map(matches.map(r=>[r.manifestNo||r.id,r]))
  const due=new Set<string>(), punctual=new Set<string>()
  const moved=new Set<string>(), moves=new Set<string>(), cancelled=new Set<string>(), added=new Set<string>()
  const events:Array<string[]>=[]
  for (const [number,task] of effective) {
    if (task.tripNo && task.workSlot && task.workDay && inMonth(task.workDay) &&
        ['待转移','转移中','已接收'].includes(task.status)) {
      const deadline=task.workDay+' '+endTime(task.workSlot)
      // The active task only. Arrival preserved in a superseded assignment never improves this rate.
      if (deadline<=now) {
        due.add(number)
        if (task.arrivedAt && (task.arrivalDay || task.arrivedAt.slice(0,10))+' '+task.arrivedAt.slice(11,16)<=deadline)
          punctual.add(number)
      }
    }
    for (const item of task.adjustmentHistory||[]) {
      if (!inMonth(item.day||item.at)) continue
      const group=item.type==='改派'?moves:item.type==='取消本次'?cancelled:item.type==='补位'?added:null
      const key=group===added?item.tripNo+'|'+number:item.id
      if (!group || group.has(key)) continue
      group.add(key)
      if (group===moves) moved.add(number)
      events.push([number,item.id,item.type,item.day||item.at.slice(0,10),item.at.slice(11),item.operator||'',item.reason||'',item.result||''])
    }
  }
  const trips=new Set(matches.map(r=>r.tripNo).filter(Boolean))
  const times=new Map<string,number>()
  let invalid=0
  for (const r of rows) {
    if (!r.tripNo || !trips.has(r.tripNo) || times.has(r.tripNo) || !r.factoryAt ||
        !inMonth(r.factoryDay || r.factoryAt)) continue
    const seconds=r.toFactoryAt ? (from(r.factoryAt)-from(r.toFactoryAt))/1000 : NaN
    if (!Number.isFinite(seconds) || seconds<0) invalid++
    times.set(r.tripNo,seconds)
  }
  const valid=[...times.values()].filter(s=>Number.isFinite(s)&&s>=0)
  return {due:due.size,punctual:punctual.size,rate:ratio(punctual.size,due.size),
    moved:moved.size,moves:moves.size,cancelled:cancelled.size,added:added.size,invalid,
    average:valid.length?Math.round(valid.reduce((n,s)=>n+s,0)/valid.length/6)/10+' 分钟':'—',events}
}
