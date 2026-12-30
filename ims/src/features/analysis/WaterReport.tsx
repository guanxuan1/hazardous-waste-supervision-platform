import { DispatchMetrics } from '../logistics/DispatchMetrics'
import { useState } from 'react'
import type { View } from '../supervision/operations'
import { entries, type Entry } from '../workspace/ledger'
import { confirmationDate, manifestKey, quantity, tonnes, tripKey, variance, waterTotals } from '../workspace/waterTotals'
import { openWaterHub } from '../shared/water/hub'
import { csv } from '../../components/operations/download.js'
import { Icon } from '../../components/icons/Icon'
import './water-report.css'

const measures = [
  ['stops','站点收运','collected','联单号','收水日期','单'],
  ['received','整车接收','received','车次号','接收日期','车次'],
  ['processed','实际处理','disposed','接收编号','处理日期','次'],
  ['billed','已对账','billingAmount','联单号','确认日期','单'],
] as const

export function WaterReport({context:c}:View) {
  const producer = c.role === '企业经办人'
  const options = producer ? measures.filter(([key])=>key==='stops'||key==='billed') : measures
  const [chosen,select] = useState<string>(producer?'stops':c.role==='处置员'?'received':'stops')
  const [month,change] = useState('')
  const [query,search] = useState('')
  const [page,turn] = useState(0)
  const rows = entries(c.data)
  const [key,label,amount,code,date] = chosen==='issued' ? ['issued','联单对账','collected','联单号','回执日期'] as const : options.find(([type])=>type===chosen) ?? options[0]
  const totals = waterTotals(rows,month,query)
  const atStop = key === 'stops' || key === 'billed' || key === 'issued'
  const matches = totals[key]
  const index = Math.min(page,Math.max(0,Math.ceil(matches.length/12)-1))
  const headings = [code,date,atStop?'产废企业':'车牌号','处置企业','废水类别',
    key==='received'?'接收编号':'车次号',
    ...(key==='stops'?['站点','申请量（吨）']:[]),
    (key==='issued'?'本站实测':label)+'量（吨）',
    ...(key==='stops'?['现场偏差（吨）']:key==='issued'?['处理回执','对账状态']:key==='received'?[]:['处理回执'])]
  const values = (r:Entry) => [
    atStop ? manifestKey(r) : key==='processed' ? r.receiveId || r.id : tripKey(r),
    (key==='stops'?r.collectDay:key==='received'?r.receiveDay:key==='processed'?r.disposeDay||r.disposedAt:key==='issued'?r.receiptAt||r.evidence?.proofAt:confirmationDate(r))?.slice(0,10),
    atStop?r.company:r.plate,r.destination,r.waterType,key==='received'?r.receiveId:r.tripNo,
    ...(key==='stops'?[r.station, r.amount]:[]),
    quantity(r,amount),
    ...(key==='stops'?[variance(r)]:key==='issued'?[r.receipt,r.billing||'待发起']:key==='received'?[]:[r.receipt || '待出具']),
  ]
  const deviations = totals.stops.filter(r => (variance(r) ?? 0) !== 0).length
  return <section className="d1-report">
    <div className="d1-tools">
      <label>统计月份 <input aria-label="统计月份" type="month" value={month} onChange={e=>{change(e.target.value);turn(0)}} /></label>
      <button onClick={()=>{change('');turn(0)}} aria-pressed={!month}>全部月份</button>
      <span>{c.actorScope}</span>
    </div>
    {!producer && c.role!=='处置员' && <DispatchMetrics rows={rows} month={month} query={query} today={c.today} asOf={c.asOf} />}
    <div className="d1-totals">
      {options.map(([type,name,k,,,unit])=>
        <button key={type} aria-pressed={type===key} onClick={()=>{select(type);turn(0)}}>
          <span>{name}</span><strong>{tonnes(totals[type],k).toLocaleString('zh-CN')} <small>吨</small></strong>
          <span>{totals[type].length} {unit}{type==='stops' && ' · 有偏差 '+deviations+' 单'}</span>
        </button>)}
      <button aria-pressed={key==='issued'} onClick={()=>{select('issued');turn(0)}}>
        <span>联单对账率</span><strong>{totals.rate==null?'—':totals.rate+'%'}</strong>
        <span>已确认 {totals.confirmed} / 已出回执 {totals.issued.length} 单</span>
      </button>
    </div>
    <div className="d1-tools">
      <h2>{label}明细</h2>{key==='issued'&&<small>按回执出具月份统计，异议单计入总数</small>}
      {!atStop && <small>同车多站按整车统计，水量不分摊</small>}
      <input type="search" placeholder="联单、企业、车次、回执" aria-label="搜索明细" value={query} onChange={e=>{search(e.target.value);turn(0)}} />
      <span>共 {matches.length} 条　{key==='issued'?'本站实测 ':''}{tonnes(matches,amount)} 吨</span>
      <button disabled={!matches.length} onClick={()=>csv(label, [headings,...matches.map(values)])}><Icon name="Download" size={15}/>导出</button>
    </div>
    <div className="d1-table"><table>
      <thead><tr>{headings.map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{matches.slice(index*12,(index+1)*12).map(r=><tr key={r.id}>{values(r).map((value,i)=>
        <td key={i}>{i===0?<button onClick={()=>openWaterHub('pickup',r.id)}>{value}</button>:key==='stops' && i===headings.length-1 && typeof value==='number' && value>0?'+'+value:value??'—'}</td>)}</tr>)}</tbody>
    </table></div>
    {!matches.length && <p role="status">当前范围暂无{label}记录</p>}
    {matches.length>12 && <footer><button disabled={!index} onClick={()=>turn(index-1)}>上一页</button>
      {index+1} / {Math.ceil(matches.length/12)}<button disabled={(index+1)*12>=matches.length} onClick={()=>turn(index+1)}>下一页</button></footer>}
  </section>
}
