import { switchBureauPosition } from '../../../../../frontend/src/components/account/api'
import { concealWorkspace } from '../../../api/session'
import { materialActions } from '../../shared/water/materials.js'
import { btn, esc, tag, kv } from '../../../components/operations/ui.js'
import { field } from '../../shared/record-controls.js'
import './d1-supervision.css'

function evidence(c, row) {
  const editing = Boolean(row)
  const sheet = c.form(editing ? '回传证据 · ' + row.id : '主动上报', [
    field('grid', '责任网格', 'text', c.current.company, { displayOnly: true }),
    field('location', '巡查地点', 'text', row?.location, { displayOnly: editing }),
    field('day', '巡查日期', 'date', row?.occurredAt?.slice(0,10) || c.today, {max:c.today}),
    field('time', '现场时间', 'time', row?.occurredAt?.slice(11) || new Date().toTimeString().slice(0,5)),
    field('facts', '现场事实', 'textarea', row?.facts, {hint: row?.correction || '如实描述现场情况。企业未核实前仅按地点登记。'}),
    field('attachment', '巡查原图', 'file', '', {full:true, accept:'image/jpeg,image/png',
      required:!row?.files?.length,hint:row?.files?.length ? '仅补文字可沿用原图，补拍请上传新照片。' : 'PNG 或 JPEG，最大 1 MB。'}),
  ], async v => {
    const file = sheet.elements.attachment.files[0]
    delete v.attachment
    if (file) {
      if (file.size > 1048576) throw Error('原图不能超过 1 MB')
      v.name = file.name
      v.dataURL = await new Promise((resolve,reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(Error('原图读取失败'))
        reader.readAsDataURL(file)
      })
    }
    return c.act(editing?'gridSubmit':'gridReport','dossiers',row?.id || '',v)
  },editing?'确认回传':'提交巡查')
}

function assign(c) {
  const options = (c.gridOfficers || []).map(s=>({label:s.grid+' · '+s.name,value:s.id}))
  const issues = c.data.alerts.filter(r=>r.status!=='已办结' && r.handling!=='产业中心')
    .map(r=>({value:r.id,label:r.id+' · '+r.type+' · '+r.company}))
  c.form('派发网格协查',[
    field('assigneeId','网格与人员','select','',{options,full:true}),
    field('caseId','关联核查工单','select','',{options:issues,required:false,full:true}),
    field('location','核查地点','text','',{full:true}),
    field('task','协查事项','textarea'),
  ],v=>c.act('gridAssign','dossiers','',v),'派发协查')
}

function decide(c,row) {
  const companies = c.data.companies.map(r=>r.name)
  c.form('研判 · '+row.id,[
    field('company','核实企业','select','',{options:companies,required:false,full:true,hint:'企业未核实可留空，转工单前须核实企业。'}),
    field('decision','研判结果','select','研判留存',{options:row.caseId?['研判留存']:['研判留存','转核查工单'],full:true}),
    field('note','意见与依据','textarea'),
  ],v=>c.act('gridDecide','dossiers',row.id,v),'提交研判')
}

function bureauSwitch(c, patrol) {
  if (location.hostname !== 'desk3.localhost' || !c.demoJurisdiction) return ''
  const demo = patrol ? c.current.id === 'D1-LOCAL-GRID' :
    c.role === '审批员' && c.current.account === 'demo02' && c.gridOfficers?.some(r=>r.id==='D1-LOCAL-GRID')
  if (!demo) return ''
  return btn(patrol ? '返回监管员' : '切换到网格员', async () => {
    await switchBureauPosition(patrol ? 'regulator' : 'grid')
    concealWorkspace()
    location.reload()
  }, 'ghost')
}

export default function GridPage(c) {
  const patrol=c.role==='网格员'
  const manage=['核查员','审批员'].includes(c.role)
  const rows=c.data.dossiers.filter(r=>r.kind==='gridTask')
  const filters = [['', '全部'], ['assigned', '我的协查'], ['reported', '我的上报']]
  const filter = patrol && filters.some(([key]) => key === c.group) ? c.group : ''
  const visible = filter ? rows.filter(row => row.mode === (filter === 'assigned' ? '协查' : '主动上报')) : rows
  const nav = patrol ? '<nav class="di-filters" aria-label="我的巡查">' + filters.map(([key, title]) =>
    '<a href="#grid' + (key ? '?group=' + key : '') + '"' + (key === filter ? ' aria-current="page"' : '') +
    '>' + title + '</a>').join('') + '</nav>' : ''
  const actionable=r=>patrol ? ['待执行','待补充'].includes(r.status) : manage && r.status==='待研判'
  const count=kind=>rows.filter(r=>r.mode===kind && r.firstReportDay).length
  const switcher=bureauSwitch(c,patrol)
  const tools=patrol ? btn('主动上报',()=>evidence(c),'primary') :
    manage && c.gridOfficers?.length ? btn('派发协查',()=>assign(c),'primary') : ''
  return '<section class="d1-inspect"><header><div>'+(patrol?'<h2>'+esc(c.current.company)+'</h2>':'')+'<p>'+
    (patrol?'仅显示本人上报和获派任务，退回后沿用原编号。':'按首次上报或回传统计，重复补充不增加巡查次数。')+
    '</p></div>'+(switcher ? '<div class="di-positions"><small>演示岗位 · '+(patrol?'网格员':'监管员')+'</small>'+switcher+'</div>' : '')+
    tools+'</header><div class="di-summary">'+
    [['待我办理',rows.filter(actionable).length],['主动上报',count('主动上报')],['协查回传',count('协查')]].map(([k,v])=>
      '<span>'+k+' <strong>'+v+'</strong> 项</span>').join('')+'</div>'+
    nav + (visible.sort((a,b)=>Number(actionable(b))-Number(actionable(a))||b.id.localeCompare(a.id)).map(r=>{
      const action=patrol && actionable(r)?btn(r.status==='待补充'?'按原号补充':'回传证据',()=>evidence(c,r),'primary compact'):
        actionable(r)?btn('退回补充',()=>c.form('退回 · '+r.id,[field('note','指定补充项','textarea')],
        v=>c.act('gridReturn','dossiers',r.id,v),'退回补充'),'compact')+btn('研判',()=>decide(c,r),'primary compact'):''
      const info=[['地点',r.location],['责任网格',r.grid],['网格员',r.assignee],['事项',r.task],['时间',r.occurredAt],
        ['现场事实',r.facts],['已核实企业',r.company],['补充要求',r.correction],['研判结论',r.conclusion]].filter(([,v])=>v)
      const issue=c.data.alerts.find(a=>a.id===r.caseId)
      return '<article><header><b>'+esc(r.id+' · '+r.mode+' · '+r.location)+'</b>'+tag(r.status)+action+'</header>'+
        kv(info)+materialActions(c,r)+(r.files||[]).map(f=>'<a class="btn compact" download href="/api/v1/file/'+encodeURIComponent(f.id)+'">'+esc(f.name)+'</a>').join('')+
        (issue?btn('查看工单 '+issue.id,()=>c.alert(issue),'compact'):'')+
        (r.gridVersions?.length?'<details><summary>历次回传（'+r.gridVersions.length+'）</summary>'+kv(r.gridVersions.map(v=>[v.at,v.facts]))+'</details>':'')+'</article>'
    }).join('') || '<article>当前没有巡查记录。'+(patrol?'可按地点主动上报。':manage&&!tools?'当前辖区尚未配置网格员。':'')+'</article>')+'</section>'
}
