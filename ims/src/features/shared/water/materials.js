import { btn, esc, kv } from '../../../components/operations/ui.js'
import { field, note } from '../record-controls.js'
import { readFile, documents } from './files.js'

const regulator = c => c.can('审批员','核查员','复核员')
const fileField = () => field('original','上传原件','file','',{accept:'.pdf,.jpg,.jpeg,.png',full:true,hint:'PDF、JPEG 或 PNG，限 1 MB。检测为本机筛查，疑点由人工核实。'})
const names = {'疑似生成':'疑似 AI 生成','疑似修图':'疑似拼接或局部修图'}
const key = (f) => ({ fileId:f.id, materialVersion:f.materialVersion })
const labels = f => (f.materialNo || f.id) + ' · V' + (f.materialVersion || 1)
const original = (file) => readFile(file).then(dataURL => ({ dataURL, name:file.name }))

export function materialActions(c,r) {
  const files = r.files || []
  if (!files.some(f=>f.materialNo)) return ''
  const pending = files.some(f=>!f.supersededBy && ['需补传','待核验'].includes(f.verification))
  const permitted = regulator(c) || c.role==='网格员' || files.some(f=>f.role===c.role && (pending || f.verification==='核验通过'))
  if (!permitted) return ''
  const show = () => c.modal('原件与检测 · '+r.id,documents(c,r,show,false))
  return btn(pending?'材料待核实':'原件核对', show,'compact')
}

export function materialControls(c,r,file) {
  if (!file.materialNo) return ''
  const active = !file.supersededBy
  const out = []
  const view = {displayOnly:true,full:true}
  const inspect = (label, action, fields) => out.push(btn(label,()=>c.form(label+' · '+labels(file),[
    field('original','材料','text',file.name,view),...fields,
  ], v => c.act(action,'dossiers',r.id,{...v,...key(file)}),label),'compact'))
  if (regulator(c)) {
    if (active && !['核验通过','需补传'].includes(file.verification)) inspect('核验原件','reviewMaterial',[
      field('decision','人工结论','select','',{options:['核验通过','需补传']}),
      field('replacement','如需补传','select','更正或补拍须上传新件',{options:['更正或补拍须上传新件','可引用同用途合格原件']}),
      note('现场依据、证号、有效期、签发信息或所需补传项'),
    ])
    inspect('登记检测反馈','screenMaterial',[
      field('status','反馈结果','select','',{options:['疑似生成','疑似修图','无法判定','检测失败','检测超时','未发现明显痕迹']}),
      field('model','检测来源与版本','text','人工登记',{hint:'外部模型待接入。已核验或过期的版本只归档反馈。'}),
      field('page','页码','number',1,{min:1,step:1,max:9999}),
      field('region','疑点坐标或位置','text','整页'),
      note('反馈内容及依据'),
    ])
  }
  if (active && (file.role===c.role || c.role==='演示管理员')) {
    const editable = ['草稿','退回修改'].includes(r.status)
    if (file.verification==='核验通过') {
      const targets=(r.files||[]).filter(f=>f.role===file.role && f.purpose===file.purpose && !f.supersededBy &&
        f.verification==='需补传' && f.allowReference)
      const fields=targets.length?[field('targetId','待补传材料','select','',{
        full:true,options:targets.map(f=>({value:f.id,label:labels(f)+' · '+f.name})),
      })]:[]
      if (targets.length || editable) inspect('引用合格原件','referenceMaterial',[...fields,note('原件沿用依据')])
    }
    if (editable || file.verification==='需补传') {
      const replace=()=>{
        const form=c.form('补传新版本 · '+labels(file),[fileField(),note('更正或补拍说明')],async v=>{
          const data=await original(form.elements.original.files[0])
          return c.act('replaceMaterial','dossiers',r.id,{...key(file),note:v.note,...data})
        },'上传并重新检测')
      }
      out.push(btn('补传新版本',replace,'compact'))
    }
  }
  return out.join('')
}

export function screening(file) {
  if (!file.materialNo) return ''
  const scan=file.screening || {}
  const previous=(file.screenHistory||[]).map(s=>[s.time,s.status,s.region,s.reason,s.late?'迟到结果，仅归档':'已登记'].join(' · '))
  const checks=(file.verifications||[]).map(v=>[v.time,v.reviewer,v.decision,v.basis].join(' · '))
  const references=(file.references||[]).map(v=>[v.time,v.issue||'本单','引用 V'+v.version,v.basis].join(' · '))
  const pages=(scan.pageChecks||[]).map(v=>['第 '+v.page+' 页',v.status,v.region].join(' · '))
  return '<small>'+esc([labels(file),file.supersededBy?'历史原件':file.verification,names[scan.status]||scan.status].filter(Boolean).join(' · '))+
    '</small><details><summary>检测依据与核验记录</summary><small>'+esc([scan.model,scan.time,'第 '+scan.page+' 页',scan.region,scan.reason].filter(Boolean).join(' · '))+
    '</small>'+[...pages,...previous,...references,...checks].map(line=>'<small>'+esc(line)+'</small>').join('')+'</details>'
}

export function matchedPermit(c,r,day = r.workDay || r.day) {
  return c.data.dossiers.filter(p=>p.kind==='waterPermit' && p.company===r.destination && p.waterType===r.waterType && p.validFrom<=day)
    .sort((a,b)=>b.validFrom.localeCompare(a.validFrom))[0]
}

export function permitArchive(c) {
  if (!c.can('处置员','审批员','核查员','复核员')) return ''
  const rows=c.data.dossiers.filter(d=>d.kind==='waterPermit')
  const add=()=>{
    const form=c.form('登记接收许可或换证',[
      field('company','处置企业','text',c.actorCompany,{displayOnly:true,full:true}),
      field('permitNumber','接收许可编号'),
      field('waterType','核准废水类别'),
      field('validFrom','有效期起','date',c.today),
      field('expiry','有效期至','date'),
      fileField(),
    ],async v=>c.act('publishPermit','dossiers','',{company:c.actorCompany,...v,...await original(form.elements.original.files[0])}),'登记许可')
  }
  const list=()=>c.modal('接收许可及历次换证',rows.map(p=>kv([
    ['处置企业',p.company],['许可编号',p.permitNumber+' · V'+p.serial],['核准类别',p.waterType],['有效期',p.validFrom+' 至 '+p.expiry],
  ])+documents(c,p,list,false)).join('') || '<p>暂无许可登记。</p>')
  return '<div class="bar"><div class="flex">'+btn('接收许可及换证记录 · '+rows.length,list,'compact')+
    (c.role==='处置员'?btn('登记接收许可或换证',add,'primary compact'):'')+'</div></div>'
}
