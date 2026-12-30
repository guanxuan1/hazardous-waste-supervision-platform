import { btn, kv } from '../../components/operations/ui.js'
import { matchedPermit } from '../shared/water/materials.js'
import { demoForm, isDemo } from '../traceability/demo-pc.js'
import {field,note} from '../shared/record-controls.js'
import {readFile} from '../shared/water/files.js'
import {addEvidence} from '../traceability/batch-evidence.js'

import { types } from './classifications.js'
export { types }
export const attributes=['申请核定','属性不清','存在争议','需要鉴别']
export const columns={ template:'申报模板', transport:'运输要求', manifestRule:'联单规则', receiver:'处置单位资质', retention:'数据留存期限及依据', grading:'异常分级规则' }
const choose=(key,label,options,value='')=>field(key,label,'select',value,{options})
const key=r=>r.kind==='pickup'?'dossiers':'batches'
export function classify(c,r){
  const route=types[0]
  c.form('属性核查 · '+r.id,[
    field('company','申报单位','text',r.company,{displayOnly:true}),
    field('material','申报物料','text',r.waterType||r.waste,{displayOnly:true}),
    field('declared','申报说明','text',[r.certainty,r.declarationBasis].filter(Boolean).join(' · ')||'历史记录待补判',{displayOnly:true,full:true}),
    field('route','核定类别','text',route,{displayOnly:true}),
    {...note('判定依据及文号'),hint:'仅在有明确依据且路径相符时核定。仍有争议请保留核查，切勿直接批准。'},
  ],v=>c.act('classify',key(r),r.id,{...v,route,objectClass:route}),'确认定性并匹配规则')
}
export function permitControls(c,r){
  const items=[]
  if (r.permitHistory?.length && c.can('审批员','核查员','复核员','处置员')) {
    items.push(btn('许可核查记录',()=>c.modal('许可核查记录 · '+r.id,
      [...r.permitHistory].reverse().map(h=>kv([
        ['作业日',h.workDay],['核准类别',h.scope],['许可编号',h.permitNumber||'人工核验'],
        ['有效期至',h.expiry],['材料版本',h.materialVersion?'V'+h.materialVersion:'历史记录'],
        ['核验时间',h.time],['核验依据',h.basis],
      ])).join('')),'compact ghost'))
  }
  if (c.can('审批员') && r.requestedAt && r.evidence?.permitted &&
      ['草稿','处理中心确认','待确认时段','待调度'].includes(r.status)){
    const update=()=>c.form('重新匹配接收许可 · '+r.id,[
      field('workDay','拟作业日','date',r.workDay||r.day,{displayOnly:r.status!=='处理中心确认',
        hint:'按拟作业日选择对应证件。调整作业安排仍需按原流程确认。'}),
    ],v=>permit(c,r,v.workDay||r.workDay||r.day),'匹配证件')
    items.push(btn('重新匹配许可',update,'compact'))
  }
  return items.join('')
}
export function permit(c,r,day=r.workDay||r.day){
  const registered = matchedPermit(c,r,day)
  const read = registered ? {displayOnly:true} : {}
  c.form('核验接收资质 · '+r.id,[
    ...(day?[field('workDay','作业日期','date',day,{displayOnly:true})]:[]),
    field('target','接收单位','text',r.destination,{displayOnly:true,full:true}),
    field('scope','核准品类或代码','text',r.code||r.waterType||'',{hint:'按许可材料录入，须匹配 '+(r.code||r.waterType)}),
    ...(registered ? [field('permitNumber','按作业日匹配的接收许可','text',registered.permitNumber+' · V'+registered.serial,read),
      field('from','许可有效期起','date',registered.validFrom,read)] : []),
    field('expiry','许可有效期至','date',registered?.expiry||'',read),
    note('核验依据与许可编号'),
  ],v=>c.act('verifyPermit',key(r),r.id,{...v,destination:r.destination,workDay:day,...(registered ? {permitId:registered.id,expiry:registered.expiry}: {})}),'核验资质')
}
export function publish(c,p) {
  const zones=[...new Set(c.data.companies.map(r=>r.zone).filter(Boolean))]
  c.form('新版本 · '+p.objectClass+' / '+p.route,[
    choose('zone','适用辖区',zones,p.zone==='通用'?'':p.zone),
    field('hours','回传时限（小时）','number',p.hours,{min:1,step:1,max:8760}),
    ...Object.entries(columns).map(([k,name])=>field(k,name,'text',p[k])),
    choose('level','计量差异等级',['低风险','中风险','高风险'],p.level),
    note('发布依据与评审编号'),
  ],v=>c.act('publishMatrix','rules','',{...v,objectClass:p.objectClass,route:p.route}),'发布至后续判定')
}
export function reconcile(c,r) {
  const confirm=r.billing==='待企业确认'
  const action=confirm?'确认对账':'发起对账'
  if (isDemo(c,r)) {
    const basis = '依据联单 '+r.manifest+' 和回执 '+r.receipt+' 核对全量处置 '+r.disposed+' 吨'
    return demoForm(c,action+' · '+r.id,[field('note','对账依据','text',basis,{full:true})],
      v=>c.act(confirm?'settle':'reconcile','batches',r.id,v),action,()=>[
        r.company+' → '+r.destination,
        basis,
        '三方已确认 · 证据 '+r.evidence.complete+'/'+r.evidence.total+' · 本机演练，不触发付款。',
      ],['note'])
  }
  if (r.kind === 'pickup') {
    const fields = [
      field('receipt','处理回执','text',r.receipt,{displayOnly:true}),
      field('quantity','本站实测收运量（吨）','text',String(r.collected ?? '待核量'),{displayOnly:true}),
    ]
    return c.form(action+' · '+r.id, fields, ()=>c.act(confirm?'settle':'reconcile','dossiers',r.id,{}),action)
  }
  c.form(action+' · '+r.id,[
    field('receipt','当前回执','text',r.receipt,{displayOnly:true}),
    field('quantity','处置量（吨）','text',String(r.disposed),{displayOnly:true}),
    note('对账依据（不触发付款）'),
  ],v=>c.act(confirm?'settle':'reconcile',key(r),r.id,v),action)
}
export function waterReceipt(c,r){
  const draft=r.processingDraft ?? r
  const required=!r.meteringVersion || r.disposed!=null
  const form=c.form('登记处理结果 · '+(r.receiveId || r.tripNo || r.id),[
    field('disposeDay','处理日期','date',draft.disposeDay || c.today,{min:r.receiveDay,max:c.today,required}),
    field('disposed','实际处理量（吨）','number',draft.disposed ?? '',{min:0.001,step:0.001,required}),
    field('discharge','排放情况','text',draft.discharge ?? '',{required}),
    field('destinationAfter','处理去向','text',draft.destinationAfter ?? '',{required}),
    field('attachment','处置凭证','file','',{required:false,full:true,accept:'.pdf,.png,.jpg,.jpeg',
      hint:'上传凭证可直接出具回执。暂缺凭证时，保存到当前接收记录继续办理。'}),
  ],async ({attachment,...values})=>{
    if(!attachment?.name) return c.act('waterReceipt','dossiers',r.id,values)
    const dataURL=await readFile(attachment)
    return c.act('saveAndIssueReceipt','dossiers',r.id,{...values,name:attachment.name,dataURL,purpose:'处置凭证'})
  },'保存处理记录')
  form?.elements.attachment.addEventListener('change',()=>{
    const issue=form.elements.attachment.files.length>0
    for (const key of ['disposeDay','disposed','discharge','destinationAfter']) form.elements[key].required=required || issue
    form.querySelector('[type=submit]').textContent=issue ? '保存并出具回执' : '保存处理记录'
  })
}
export function billingOpinion(c,r) {
  const review = r.billing === '对账待核实'
  const label = review ? '核实对账异议' : '提出对账异议'
  c.form(label+' · '+r.id,[note(review ? '核实结果' : '异议依据')],
    v=>c.act(review?'reviewBill':'disputeBill','dossiers',r.id,v),label)
}
export function evidenceFile(c,r,purpose){
  addEvidence(r,c,key(r),purpose)
}
export function pendingParties(c, b) {
  if (b.status !== '已处置' || !b.receipt || !b.manifest || !['已确认', '已办结'].includes(b.manifestStatus)) return []
  return ['企业经办人', '驾驶员', '处置员'].filter(party => c.can(party) &&
    !(b.observations ?? []).some(o => o.kind === 'confirm' && o.party === party &&
      o.manifest === b.manifest && o.receipt === b.receipt && o.manifestRevision === (b.manifestRevision ?? 0)))
}

export function confirmManifest(c, b) {
  const parties = pendingParties(c, b)
  if (!parties.length) return c.toast('当前没有待确认的联单')
  if (isDemo(c,b) && parties.length===1 && c.role===parties[0]) {
    const ledger = c.role==='企业经办人' && Number(b.handover)===Number(b.amount) &&
      !(b.observations || []).some(o=>o.kind==='ledger')
    return demoForm(c, '确认联单 · '+b.id, [],
      ()=>c.act('demoConfirm','batches',b.id,{manifest:b.manifest,receipt:b.receipt}),
      '确认当前版本', ()=>[
        b.company+' → '+b.destination,
        '联单 '+b.manifest+' · 处置回执 '+b.receipt,
        '交接 '+b.handover+' 吨 · 签收 '+b.received+' 吨 · 处置 '+b.disposed+' 吨',
        (ledger?'按全量转出生成模拟库存记录。':'')+'本次仅确认'+c.role+'一方。',
      ])
  }
  const fixed = { displayOnly: true }
  c.form('联单三方确认 · ' + b.id, [
    parties.length === 1 ? field('party', '确认方', 'text', parties[0], fixed) : choose('party', '确认方', parties),
    field('manifest', '当前联单', 'text', b.manifest, fixed),
    field('receipt', '当前处置回执', 'text', b.receipt, fixed),
    field('at', '确认时间', 'datetime-local', (c.asOf || '').replace(' ', 'T').slice(0, 19), { step: 1 }),
    note('确认依据'),
  ], v => c.act('collect', 'batches', b.id, {
    ...v, kind: 'confirm', party: parties.length === 1 ? parties[0] : v.party,
    manifest: b.manifest, receipt: b.receipt, source: '监管工作台', recordId: crypto.randomUUID(),
  }), '确认当前版本')
}

export function activeCoefficients(c, name) {
  return c.data.rules.filter(rule => rule.type === '产废强度系数' && rule.status === '启用' &&
    rule.releaseState === '已发布' && rule.reagent === name && rule.validFrom <= c.today && rule.validUntil >= c.today)
}

export function assignReagent(c,b) {
  const records=c.data.reagents.filter(r=>r.company===b.company&&r.site===b.site&&r.date===b.date&&r.status==='正常')
  if (!records.length) return c.toast('请先在试剂台账登记同企业、点位和业务日的试剂消耗')
  const rows = records.filter(r => !activeCoefficients(c, r.name).length)
  if (!rows.length) return c.toast('试剂已有生效系数，请在产废强度校验中核对适用范围和剩余用量，选择“分摊试剂并核算”')
  c.form('试剂分摊 · '+b.id,[
    choose('reagentId','同日试剂记录',rows.map(r=>({value:r.id,label:r.name+' · '+r.id})),rows.length===1 ? rows[0].id : ''),
    field('usageKg','本批消耗（kg）','number','',{min:0.001,step:0.001,hint:isDemo(c,b)?'台账不唯一、系数缺失或可分摊余额不足。请核实本批实际消耗。':''}),
    field('source','来源系统','text',isDemo(c,b)?'东莞测试版人工分摊':''),
    field('recordId','源记录号','text',isDemo(c,b)?crypto.randomUUID():''),
    field('at','消耗时间','datetime-local',isDemo(c,b)?b.date+'T09:00':'',{step:1}),
  ],v=>c.act('collect','batches',b.id,{...v,kind:'reagent'}),'登记分摊')
}
