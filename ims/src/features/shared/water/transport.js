import { btn, esc, tag } from '../../../components/operations/ui.js'
import { field, note } from '../record-controls.js'
import { openWaterHub } from './hub'

export const reportable = r => r.kind === 'pickup' && !r.waitingForStop && ['待转移', '转移中'].includes(r.status)
export function reportTransport(c, row) {
  const transport = ['路线偏离', '异常停留', '车辆故障', '其他运输异常']
  const options = !row.pumpingAt && row.collected == null && row.pickupStage !== '已核验' ? ['无法收水', '类别不符', ...transport] : transport
  c.form('上报异常 · ' + row.id, [
    field('task', '当前任务', 'text', [row.plate,row.tripNo,row.station || row.company].filter(Boolean).join(' · '), {displayOnly:true}),
    field('type', '异常类型', 'select', '', {options}),
    field('day', '发生日期', 'date', c.today, {max:c.today}),
    field('time', '发生时间', 'time', new Date().toTimeString().slice(0,5)),
    field('endTime', '结束时间（可选）', 'time', '', {required:false}),
    field('location', '发生地点'),
    note('现场情况'),
  ], v => c.act('reportTransport','dossiers',row.id,{...v,dispatchId:row.dispatchId}), '提交异常')
}

// A regulatory decision does not close an enterprise's original objection on behalf of the operator.
export function centerReview(c, event) {
  const record = c.data.dossiers.find(r => r.id === event.source)
  const returned = record?.handoverReview === '待中心办结' && event.id === record.handoverAlert && event.status === '已办结'
  if (!returned && (event.handling !== '产业中心' || event.status !== '待核查')) return ''
  if (!record?.canManageTransport) return '待产业中心核实'
  return btn('核实异常', () => c.form('核实异常 · ' + event.id, [
    field('source', '联单及车辆', 'text', [record.id,record.tripNo,record.plate].filter(Boolean).join(' · '), {displayOnly:true}),
    field('reason', '异常情况', 'text', event.reason, {displayOnly:true}),
    field('decision', '处理方式', 'select', returned ? '核实办结' : '', {options:returned ? ['核实办结'] : ['核实办结','转环境局核查']}),
    note('核实依据与处理结果'),
  ], v => c.act('reviewTransport','dossiers',record.id,{...v, incidentId:event.id}), '提交处理结果'), 'primary compact')
}

function registerPosition(c,rows) {
  const options=rows.map(r=>({value:r.id,label:[r.id,r.tripNo,r.plate].join(' · ')}))
  const editor=c.form('登记车辆定位',[
    field('id','执行中任务','select','',{options}),
    field('trackId','轨迹记录编号'),
    field('signal','定位状态','select','正常定位',{options:['正常定位','轨迹缺段']}),
    field('day','定位日期','date',c.today,{max:c.today}),
    field('time','开始时间','time'),field('endTime','结束时间','time','',{required:false}),
    field('location','车辆位置'),field('note','登记说明','textarea','',{required:false}),
  ],({id,...values})=>c.act('trackPosition','dossiers',id,values),'登记定位')
  if (!editor) return
  const {signal,location,endTime}=editor.elements
  signal.onchange=()=>{
    const gap=signal.value==='轨迹缺段'
    location.disabled=location.parentElement.hidden=gap
    endTime.required=gap
  }
}

function registerTrack(c,row,p) {
  c.form('登记定位预警',[
    field('task','车辆与定位记录','text',[p.tripNo,p.plate,p.trackId].join(' · '),{displayOnly:true}),
    field('type','预警类型','select','',{options:['路线偏离','异常停留']}),
    field('day','发生日期','date',p.from.slice(0,10),{max:c.today}),
    field('time','开始时间','time',p.from.slice(-5)),field('endTime','结束时间','time',p.until.slice(-5)),
    field('location','发生地点','text',p.location),note('定位预警情况'),
  ],values=>c.act('trackTransport','dossiers',row.id,{...values,trackId:p.trackId}),'登记预警')
}

function positionRecords(c,rows) {
  const sources=rows.flatMap(row=>(row.positionLog || []).map(p=>({row,p})))
    .sort((a,b)=>b.p.from.localeCompare(a.p.from))
  if (!sources.length) return ''
  return '<details><summary>车次定位登记 · '+sources.length+' 条</summary>'+sources.map(({row,p})=>{
    const canAlert=row.canManageTransport && reportable(row) && row.tripNo===p.tripNo && p.signal==='正常定位'
    return '<div class="gov-line"><strong>'+esc(p.trackId)+'</strong><div>'+
      esc([p.tripNo,p.plate,p.location || p.signal].join(' · '))+'<small>'+
      esc([p.from,p.until!==p.from && '至 '+p.until,p.note].filter(Boolean).join(' · '))+'</small></div>'+
      (canAlert?btn('登记定位预警',()=>registerTrack(c,row,p),'compact'):tag(p.signal))+'</div>'
  }).join('')+'</details>'
}

function statements(event) {
  return (event.transportEvidence || []).map(e=>'<small>'+
    esc([e.origin,e.reference,e.from,e.until && e.until!==e.from && '至 '+e.until,e.location,e.description].filter(Boolean).join(' · '))+
    '</small>').join('')
}

export function transportPanel(c) {
  const driver = c.role === '驾驶员'
  const tasks = c.data.dossiers.filter(r => r.kind === 'pickup')
  if (!driver && !tasks.some(r=>r.canManageTransport)) return ''
  const active = driver ? tasks.filter(reportable) : []
  const reports = c.data.alerts.filter(r => r.handling && tasks.some(t=>t.id === r.source))
  const register=tasks.filter(t=>t.canManageTransport && t.tripNo && !t.factoryAt && reportable(t))
  const positions=positionRecords(c,tasks)
  if (!driver && !reports.length && !register.length && !positions) return ''
  const lines = active.map(row =>
    '<div class="gov-line">' + btn(esc(row.id),() => openWaterHub('pickup',row.id)) +
    '<div><b>' + esc(row.station || row.company) + '</b><small>' + esc([row.plate,row.waterType,row.status].join(' · ')) + '</small></div>' +
    btn('上报异常',()=>reportTransport(c,row),'compact primary') + '</div>')
  for (const r of reports) {
    const action = centerReview(c,r)
    lines.push('<div class="gov-line">' + btn(esc(r.id),()=>c.alert(r)) +
      '<div><b>' + esc(r.type + ' · ' + r.source) + '</b>' +
      (statements(r) || '<small>' + esc([r.occurredAt,r.location,r.reason].filter(Boolean).join(' · ')) + '</small>') + '</div>' +
      '<div>' + (action || tag(r.status)) + '</div></div>')
  }
  return '<section class="gov ports" aria-label="异常反馈"><div class="gov-bar"><h3>' +
    (driver ? '异常反馈' : '收运异常与交接异议') + '</h3>' +
    (register.length?btn('登记车辆定位',()=>registerPosition(c,register),'compact'):'') + '</div>' + positions +
    (lines.join('') || (driver?'<p>暂无可上报的任务。派车后可在此反馈站点和运输异常。</p>':'<p>暂无异常记录。</p>')) + '</section>'
}
