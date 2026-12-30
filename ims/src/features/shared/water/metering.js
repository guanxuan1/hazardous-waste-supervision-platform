import { btn, esc, kv } from '../../../components/operations/ui.js'
import { field, note } from '../record-controls.js'
import { processSheet } from './forms.js'
import { stationStep } from './records.js'
import { evidenceFile, waterReceipt } from '../../workspace/regulation.js'

const view = (key,label,v) => field(key,label,'text',v,{displayOnly:true,required:false})
const select = (key,label,options) => field(key,label,'select','',{options})
const quantity = (key,label,required=true) => field(key,label,'number','',{min:0,step:'0.001',required})
const submit = (c,r,key,title,fields,map=v=>v) =>
  c.form(title+' · '+r.id,fields,v=>c.act(key,'dossiers',r.id,map(v)),title)
const currentStation = r => view('task','本站作业',[r.tripNo,r.plate,r.station,r.waterType].join(' · '))

function sourceSheet(c,r,kind) {
  const fields = [currentStation(r),field('instrument','原仪表或罐体编号'),field('reference','原始记录编号')]
  if (kind !== '仪表影像') {
    const flow = kind==='管路流量'
    const unit = flow ? '（m³）' : '（cm）'
    fields.push(quantity('startReading','起始读数'+unit),quantity('endReading','结束读数'+unit))
    if (flow) fields.push(
      field('calibration','校准有效期至','date'),select('condition','累计表状态',['无清零或回流','发生清零或回流']),
      field('fromTime','泵送开始','time'),field('toTime','泵送结束','time'))
    else fields.push(
      select('tankSide','罐体用途',['供液罐','接收罐']),
      select('condition','视频现场条件',['刻度清晰、液面稳定、姿态正常','条件不足']),
      field('tankTable','罐容标定表编号','text','',{required:false,placeholder:'缺表仅作佐证'}),
      quantity('fromVolume','起始刻度对应容积（m³）',false),quantity('toVolume','结束刻度对应容积（m³）',false))
    fields.push(quantity('density','废水密度（kg/m³）',false),
      field('densityBasis','密度依据','text','',{required:false,placeholder:'无依据不折算重量'}))
  }
  fields.push(field('note','登记说明','textarea','',{required:false}))
  submit(c,r,'meterReading','登记'+kind,fields,v=>({...v,sourceKind:kind,pumpingAt:r.pumpingAt}))
}

export function transferSheet(c,r,arrive=false) {
  const expected=c.data.dossiers.filter(s=>s.kind==='pickup' && s.tripNo===r.tripNo)
    .sort((a,b)=>a.stopIndex-b.stopIndex).map(s=>s.id)
  const fields=[view('truck','车次及车辆',r.tripNo+' · '+r.plate),view('center','接收单位',r.destination),
    {...view('expected','本车有效联单',expected.join('、')),full:true}]
  if (arrive) return submit(c,r,'factoryArrival','到厂打卡',fields,()=>({manifestIds:expected}))
  fields.push(view('issues','清单差异',r.transferIssues.join('、')))
  fields.push(field('manifestIds','实际移交联单号（每行一个或逗号分隔）','textarea',
    r.transferList.join('\n'),{full:true}))
  submit(c,r,'matchTransfer','复查移交清单',fields,
    v=>({manifestIds:v.manifestIds.split(/[,，\s、]+/).filter(Boolean)}))
}

export function startProcessing(c,r) {
  submit(c,r,'startProcessing','开始处理',[view('receive','接收编号',r.receiveId),view('amount','整车实收（吨）',r.received)])
}

export function meterReview(c,r) {
  if (!r?.meterReviewPending || !c.can('审批员','核查员')) return ''
  return btn('核查多源计量',()=>{
    const values=[r.verifiedAmount,...r.meterReadings.map(x=>x.tonnes).filter(v=>v!=null)]
    submit(c,r,'reviewMetering','核查多源计量',[currentStation(r),view('base','本站主计量（吨）',r.verifiedAmount),
      ...r.meterReadings.map((x,i)=>view('source'+i,x.sourceKind+' · '+x.instrument,
        [x.reference,x.densityBasis,x.reason || x.tonnes+' 吨'].filter(Boolean).join(' · '))),
      select('adopted','核查采用值（吨）',[...new Set(values.map(String))]),note('标定核对及采用依据')])
  },'compact primary')
}

export function meteringActions(c,r) {
  if (r.kind!=='pickup' || !r.meteringVersion) return ''
  const items=[meterReview(c,r)]
  const add=(label,open,style='primary')=>items.push(btn(label,open,'compact '+style))
  const step=(action,label)=>add(label,()=>processSheet(c,r,action,label))
  const driver=c.role==='驾驶员'
  const lead=!r.stopIndex || r.stopIndex===1
  const operator=c.can('处置员')
  if (driver && r.status==='待转移' && !r.waitingForStop && !r.routeNotice && r.taskRole!=='审批员'
      && ['已到达','已核验'].includes(r.pickupStage)) {
    if (r.siteMismatch) items.push('<small class="ww-warn">'+esc(r.siteMismatch)+'</small>')
    if (r.pickupStage==='已核验') {
      if (r.handoverAt && r.evidence?.photo && !r.meterReviewPending) step('collect','确认收水')
    } else {
      const {action,label}=stationStep(r,c.today)
      step(action,label)
      if (r.pumpingAt) add('补充计量佐证',()=>c.modal('补充计量佐证 · '+r.id,'<div class="flex">'+
        ['管路流量','视频液位','仪表影像'].map(type=>btn(type,()=>sourceSheet(c,r,type))).join('')+'</div>'),'ghost')
    }
    if (!r.evidence?.photo) add('上传现场影像',()=>evidenceFile(c,r,'现场影像'),'ghost')
  }
  if (r.status==='转移中' && lead && r.tripReady) {
    if (driver && !r.factoryAt) add('到厂打卡',()=>transferSheet(c,r,true))
    if (operator && r.factoryAt) {
      if (r.transferIssues?.length) add('复查移交清单',()=>transferSheet(c,r))
      else add('确认整车接收',()=>processSheet(c,r,'receive','确认整车接收'))
    }
  }
  if (r.status==='已接收' && operator && lead && !r.receipt) {
    if (!r.processingAt) add('开始处理',()=>startProcessing(c,r))
    else {
      add(r.processingDraft?'继续填写处理结果':r.disposed==null?'登记处理结果':'修改处理结果',()=>waterReceipt(c,r))
      if (r.disposed!=null) add('回传处置凭证',()=>evidenceFile(c,r,'处置凭证'))
    }
  }
  return items.join('')
}

export function meteringHistory(c,r) {
  if (!r.meteringVersion) return ''
  const summary=r.meterSummary
  const rows=[
    ['站点核对',r.siteMismatch || r.siteCheckedAt],['本站交接号',r.handoverId],['接水开始',r.pumpingAt],
    ...(r.weighHistory || []).map(w=>[w.method,[w.plate,w.scaleId,w.weight+' 吨',w.sourceLabel,'校准至 '+w.calibration,w.recordedAt,w.reason].filter(Boolean).join(' · ')]),
    ...(r.meterReadings || []).map(x=>[x.sourceKind,[x.instrument,x.reference,
      x.unit && x.startReading+' → '+x.endReading+' '+x.unit,x.condition,x.tankTable,x.calibration,
      x.fromTime && x.fromTime+'–'+x.toTime,x.volume!=null && x.volume+' m³',x.density && x.density+' kg/m³',
      x.densityBasis,x.tonnes && x.tonnes+' 吨',x.reason,x.note].filter(Boolean).join(' · ')]),
    ['多源计量',summary && [summary.sources+' 个可比来源',summary.difference!=null && '极差 '+summary.difference+' 吨',
      summary.limit!=null && '限值 '+summary.limit+' 吨',r.meterReview?'已核查':summary.status].filter(Boolean).join(' · ')],
    ['核查采用',r.meterReview && [r.meterReview.adopted+' 吨',r.meterReview.reviewer,r.meterReview.basis].join(' · ')],
    ['驾驶员意见',r.driverOpinion && [r.measuredBy,r.driverOpinion,r.driverOpinionAt].join(' · ')],
    ['离站',r.departedAt],['到厂登记',r.factoryAt],
    ...(r.transferHistory || []).map(t=>['移交清单',[t.at,t.by,t.ids.join('、'),t.issues.join('、') || '核对一致'].join(' · ')]),
    ['实际开工',r.processingAt],
    ...(r.receiptDrafts || []).map(d=>['处理结果 第 '+d.version+' 版',[d.at,d.disposed!=null && d.disposed+' 吨',d.discharge,d.destinationAfter].filter(Boolean).join(' · ')]),
  ].filter(([,v])=>v)
  return rows.length?'<h3>现场作业与整车移交</h3>'+kv(rows):''
}
