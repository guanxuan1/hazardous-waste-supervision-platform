import {field,note} from '../shared/record-controls.js'
import {addEvidence} from '../traceability/batch-evidence.js'

import { types } from './classifications.js'
export { types }
export const attributes=['申请核定','属性不清','存在争议','需要鉴别']
export const columns={ template:'申报模板', transport:'运输要求', manifestRule:'联单规则', receiver:'处置单位资质', retention:'数据留存期限及依据', grading:'异常分级规则' }
const choose=(key,label,options,value='')=>field(key,label,'select',value,{options})
const key=r=>r.kind==='pickup'?'dossiers':'batches'
export function classify(c,r){
  const route=r.kind==='pickup'?types[0]:types[1]
  const options=r.objectClass===types[2]?[types[2]]:[route,types[2]]
  c.form('属性核查 · '+r.id,[
    field('company','申报单位','text',r.company,{displayOnly:true}),
    field('material','申报物料','text',r.waterType||r.waste,{displayOnly:true}),
    field('declared','申报说明','text',[r.certainty,r.declarationBasis].filter(Boolean).join(' · ')||'历史记录待补判',{displayOnly:true,full:true}),
    choose('objectClass','监管对象分类',options,options.includes(r.objectClass)?r.objectClass:''),
    choose('route','核定适用路径',[route],route),
    {...note('判定依据及文号'),hint:'仅在有明确依据且路径相符时核定。仍有争议请保留核查，切勿直接批准。'},
  ],v=>c.act('classify',key(r),r.id,v),'确认定性并匹配规则')
}
export function permit(c,r){
  c.form('核验接收资质 · '+r.id,[
    field('target','接收单位','text',r.destination,{displayOnly:true,full:true}),
    field('scope','核准品类或代码','text','',{hint:'按许可材料录入，须匹配 '+(r.code||r.waterType)}),
    field('expiry','许可有效期至','date'),
    note('核验依据与许可编号'),
  ],v=>c.act('verifyPermit',key(r),r.id,{...v,destination:r.destination}),'核验资质')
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
  c.form(action+' · '+r.id,[
    field('receipt','当前回执','text',r.receipt,{displayOnly:true}),
    field('quantity','处置量（吨）','text',String(r.disposed),{displayOnly:true}),
    note('对账依据（不触发付款）'),
  ],v=>c.act(confirm?'settle':'reconcile',key(r),r.id,v),action)
}
export function waterReceipt(c,r){
  c.form('收水处理回执 · '+r.id,[
    field('receipt','处置回执号'),field('disposed','处理量（吨）','number',r.received,{min:0.001,step:0.001}),
    note('处理依据及处理方式'),
  ],v=>c.act('waterReceipt','dossiers',r.id,v),'登记回执')
}
export function evidenceFile(c,r,purpose){
  addEvidence(r,c,key(r),purpose)
}
export function confirmManifest(c,b) {
  const parties=['企业经办人','驾驶员','处置员'].filter(s=>c.can(s))
  c.form('联单三方确认 · '+b.id,[
    choose('party','确认方',parties,parties.length===1?parties[0]:''),
    field('manifest','当前联单','text',b.manifest), field('receipt','当前处置回执','text',b.receipt),
    field('source','来源系统'),field('recordId','源记录号'),field('at','确认时间','datetime-local','',{step:1}),
    note('确认依据')
  ],v=>c.act('collect','batches',b.id,{...v,kind:'confirm'}),'确认当前版本')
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
    choose('reagentId','同日试剂记录',rows.map(r=>({value:r.id,label:r.name+' · '+r.id}))),
    field('usageKg','本批消耗（kg）','number','',{min:0.001,step:0.001}),
    field('source','来源系统'),field('recordId','源记录号'),field('at','消耗时间','datetime-local','',{step:1}),
  ],v=>c.act('collect','batches',b.id,{...v,kind:'reagent'}),'登记分摊')
}
