import { csv } from '../../components/operations/download.js'
import { dispatchMetrics, type DispatchFilter } from './dispatchStats'

export function DispatchMetrics(scope:DispatchFilter) {
  const m=dispatchMetrics(scope)
  const rows=[
    ['按时到站率',m.rate,'按时 '+m.punctual+' / 应到 '+m.due+' 站'],
    ['平均运输时长',m.average,'起止时间异常 '+m.invalid+' 车次'],
    ['改派联单',m.moved+' 单','有效改派 '+m.moves+' 次'],
    ['取消本站',m.cancelled+' 次','补位 '+m.added+' 站次'],
  ]
  const headings=['联单号','调整编号','调整类型','业务日期','操作时间','经办人','原因','原车处理']
  return <details className="dispatch-stats">
    <summary>调度调整与时效　按时到站率 {m.rate}　改派 {m.moved} 单 / {m.moves} 次</summary>
    <div className="d1-tools">
      <small>按最终作业时段结束时间统计应到站点。改派只计新车，到期未到计入分母。</small>
      <button onClick={()=>csv('调度调整与时效', [['指标','结果','明细'],...rows,[],headings,...m.events])}>导出调度统计</button>
    </div>
    <div className="d1-totals">{rows.map(([title,value,detail])=>
      <div key={title}><span>{title}</span><p><strong>{value}</strong></p><small>{detail}</small></div>)}</div>
    {m.events.length>0 && <div className="d1-table" style={{maxHeight:300}}>
      <table><thead><tr>{headings.map(item=><th key={item}>{item}</th>)}</tr></thead>
        <tbody>{m.events.map(row=><tr key={row.slice(0,3).join('/')} >{row.map((item,i)=><td key={i}>{item||'—'}</td>)}</tr>)}</tbody>
      </table>
    </div>}
  </details>
}
