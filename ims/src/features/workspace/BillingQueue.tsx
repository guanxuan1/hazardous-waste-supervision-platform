import { useState } from 'react'
import type { Operations } from '../supervision/operations'
import { billable, entries, type Entry } from './ledger'
import { billingOpinion } from './regulation.js'

function snapshot(r:Entry) {
  return {id:r.id, receipt:r.receipt, collected:r.collected, cycle:r.billHistory?.length||0}
}

export default function BillingQueue({c,rows}:{c:Operations;rows:Entry[]}) {
  const [items,setItems]=useState<ReturnType<typeof snapshot>[]>([])
  const [feedback,show]=useState('')
  const [pending,lock]=useState(false)
  const [confirming,setConfirming]=useState(false)
  const operator=c.role==='处置员'
  const eligible=rows.filter(r=>billable(r) && r.receipt && r.collected!=null &&
    (operator ? !r.billing||r.billing==='待更正' : r.billing==='待企业确认'))
  const first=eligible[0]
  if(!operator && c.role!=='企业经办人') return null
  if(!first && !feedback && !items.length) return null
  async function submit() {
    lock(true)
    try {
      if(!operator) {
        await c.act('settle','dossiers',first.id,{})
        show(first.id+' 已确认')
        return
      }
      const saved=await c.act('batchReconcile','dossiers','',{items})
      const after=new Map(entries(saved.data).map(r=>[r.id,r]))
      const skipped=items.flatMap(item=>{
        const row=after.get(item.id)
        if(row?.billing==='待企业确认' && row.billHistory?.[item.cycle]?.note==='批量发起') return []
        return [item.id+' · '+(row?.evidence.missing.join('、')||row?.billing||'单据已变更')]
      })
      show(['已发起 '+(items.length-skipped.length)+' 单，跳过 '+skipped.length+' 单',...skipped].join('　'))
      setItems([])
    } catch(error) {
      show(error instanceof Error ? error.message : '请刷新后重试')
    } finally { lock(false) }
  }
  return <section aria-label={operator?'批量发起对账':'逐单确认对账'}>
    {operator && (items.length>0||first) ? <details>
      <summary>批量发起对账 · 已选 {items.length} 单</summary>
      <div className="gov-bar">
        <button disabled={pending} onClick={()=>setItems(eligible.slice(0,300).map(snapshot))}>全选可发起{eligible.length>300?'（前 300 单）':''}</button>
        <button disabled={pending} onClick={()=>setItems([])}>清空</button>
        <button disabled={pending||!items.length} onClick={submit}>发起选中对账</button>
      </div>
      <div style={{maxHeight:'14rem', overflow:'auto'}}>{eligible.map(r=>{
        const checked=items.some(item=>item.id===r.id)
        return <label key={r.id} style={{display:'block',padding:'6px'}}>
          <input type="checkbox" disabled={pending||(!checked && items.length>=300)} checked={checked}
            onChange={()=>setItems(checked ? items.filter(i=>i.id!==r.id) : [...items,snapshot(r)])}/>
          {r.id}　{r.company}　{r.collected} 吨　回执 {r.receipt}
        </label>
      })}</div>
    </details> : !operator && first && <div className="gov-bar">
      {confirming ? <>
        <b>{first.id}　{first.destination}　本站 {first.collected} 吨　回执 {first.receipt}</b>
        <button disabled={pending} onClick={submit}>{eligible.length>1?'确认并查看下一单':'确认本单'}</button>
        <button disabled={pending} onClick={()=>billingOpinion(c,first)}>提出本单异议</button>
        <button onClick={()=>setConfirming(false)}>返回列表</button>
      </> : <button onClick={()=>setConfirming(true)}>逐单核对（{eligible.length}）</button>}
    </div>}
    {feedback && <p role="status">{feedback}</p>}
  </section>
}
