import { totalsFor } from '../quarter.js'
import { btn, esc, table, tag } from '../../../components/operations/ui.js'
import { field } from '../../shared/record-controls.js'
import './d1-supervision.css'

function edit(c,r={}) {
  const companies=c.data.companies.filter(x=>x.type==='产废企业').map(x=>x.name)
  const number=(k,title)=>field(k,title,'number',r[k],{min:0,step:'any',required:false})
  c.form((r.id?'补充核算资料 · '+r.lineNo:'登记物料消耗明细'),[
    field('company','产废企业','select',r.company,{options:companies,displayOnly:!!r.id,full:true}),
    field('lineNo','原台账明细编号','text',r.lineNo,{displayOnly:!!r.id}),
    field('day','消耗日期','date',r.day||c.today,{max:c.today}),
    field('process','生产工艺','text',r.process), field('waterType','废水类别','text',r.waterType),
    field('material','物料名称','text',r.material),number('usageKg','消耗量（千克）'),
    number('lower','系数下限（千克/千克）'),number('upper','系数上限（千克/千克）'),
    field('validFrom','系数生效日','date',r.validFrom,{required:false}),
    field('validTo','系数截止日','date',r.validTo,{required:false}),
    field('basis','系数版本及适用依据','text',r.basis,{required:false,full:true,hint:'缺少用量、适用依据或有效系数时保留待补资料，核算不用于对账。'}),
  ],v=>c.act('saveQuarter','dossiers',r.id||'',{...v,company:r.company||v.company,lineNo:r.lineNo||v.lineNo}),'保存并核算')
}

export default function QuarterPage(c) {
  const rows=c.data.dossiers.filter(r=>r.kind==='quarterMaterial')
  const manager=['审批员','核查员'].includes(c.role)
  const groups=totalsFor(rows)
  const base=[['自然季度','quarter'],['产废企业','company'],['生产工艺','process'],['废水类别','waterType']]
  return '<section class="d1-inspect"><header><div><p>物料消耗量（千克）× 工艺系数 ÷ 1000。仅供趋势研判，不影响收运及对账。</p></div>'+
    (manager?btn('登记物料明细',()=>edit(c),'primary'):'')+'</header>'+
    table({title:'季度核算结果',rows:groups,search:'搜索企业、工艺或类别',filters:[['quarter','全部季度'],['waterType','全部类别']],
      columns:[...base,['明细数','count'],['理论产废量（吨）','range']]})+
    table({title:'物料消耗台账',rows,search:'搜索明细编号、企业或物料',filters:[['status','全部状态'],['quarter','全部季度']],
      columns:[['明细编号','lineNo'],['消耗日期','day'],['企业','company'],['物料','material'],['消耗量（千克）','usageKg'],
       ['系数下限','lower'],['系数上限','upper'],['适用依据','basis'],['结果',r=>tag(r.status)],
       ...(manager?[['操作',r=>btn('补充或重算',()=>edit(c,r),'compact')]]:[])]})+'</section>'
}
