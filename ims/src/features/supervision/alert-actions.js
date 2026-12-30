import { readFile } from '../shared/water/files.js'
import { centerReview } from '../shared/water/transport.js'
import { btn, form, icon } from '../../components/operations/ui.js'
import { field, note } from '../shared/record-controls.js'
import { applications, applicationTypes } from '../workspace/water-tasks'

export const office = (c,role,r) => c.can(role) || (c.role==='审批员' && c.demoJurisdiction &&
  (!r || c.data.dossiers.some(d=>d.id===r.source)))

export function raise(c, record) {
  const rows = applications(c.data.dossiers)
  const options = rows.map(r => ({ value: r.id, label: [r.id, r.company, applicationTypes[r.kind]].join(' · ') }))
  const selected = rows.find(r => r.id === record?.id)
  form(
    '登记预警',
    [
      field('source', '关联业务单', 'select', selected?.id, { options, full: true }),
      field('type', '预警类型', 'select', '', {
        allowOther: true,
        options: ['计量待核实', '收运超时', '交接异议', '材料待补证'],
      }),
      field('level', '风险等级', 'select', '中风险', { options: ['低风险', '中风险', '高风险'] }),
      field('reason', '核查事项', 'textarea'),
    ],
    values => c.act('save', 'alerts', '', {
      ...values, company: rows.find(r => r.id === values.source)?.company,
    }),
  )
}

export function registerAlertButton(c) {
  return office(c,'核查员') && applications(c.data.dossiers).length ?
    btn(icon('Plus') + '登记预警', () => raise(c), 'primary') : ''
}

export function reviewActions(r, c) {
  const center = centerReview(c, r)
  if (center) return center
  if (r.handling === '产业中心') return ''
  const eligible = r.type === '账实偏差' && r.evidencePack?.referralEligible && !r.referralPending
  const perform = (action, title, fields) =>
    c.form(title + ' · ' + r.id, fields, (v) => c.act(action, 'alerts', r.id, v), title)
  function process(action, title) {
    const fields = [
      field('basis', '复核依据', 'textarea', '', {
        hint: '请填写所核对的记录编号、计量凭证或调查材料。',
      }),
      field('conclusion', '复核结论', 'textarea', '', {
        hint: action === 'return' ? '请写明退回原因及补证要求。' : '请写明核查结果和处理意见。',
      }),
    ]
    if (action==='return' && source) fields.push(field('supplementRole','补证责任方','select','企业经办人',{
      options:['企业经办人',...(source.destination?['处置员']:[]),...(source.kind==='pickup'?['管理员']:[])],
      hint:'仅指定责任方可按本工单补交材料。管理员由产业中心办理。',
    }))
    if (action === 'refer') {
      fields.push(
        field('assessment', '人工核实结果', 'select', '', { options: ['无合理解释'] }),
        field('explanationReview', '说明核实情况及未采纳原因', 'textarea', '', {
          hint: '只登记模拟移送，不向外发送。工单须补充移送反馈后再次复核。',
        }),
      )
    } else if (action === 'close' && (eligible || r.referralPending)) {
      fields.push(field('explanationReview', r.referralPending ? '移送反馈' : '偏离解释及采纳依据', 'textarea'))
    }
    perform(action, title, fields)
  }

  const enterprise = c.role === '演示管理员' || (c.role === '企业经办人' && r.company === c.actorCompany)
  const source = c.data.dossiers.find(d=>d.id===r.source)
  const statement = (action, title) => btn(title, () => {
    const fields = [note(title + '内容及依据')]
    if (!source) return perform(action,title,fields)
    const originals = (source.files||[]).filter(f=>!f.supersededBy && f.role===c.role && f.verification==='核验通过')
    if (originals.length) fields.push(field('fileId','引用本业务合格原件','select','',{
      required:false,full:true,options:[{value:'',label:'不引用'},...originals.map(f=>({
        value:f.id,label:[f.materialNo,'V'+f.materialVersion,f.name].join(' · '),
      }))],
    }))
    fields.push(field('evidence','补交新原件','file','',{
      required:false,full:true,accept:'.pdf,.jpg,.jpeg,.png',hint:'更正或补拍应上传新件。引用与补传只能选择一种方式。',
    }))
    const editor = c.form(title+' · '+r.id,fields,async v=>{
      const file = editor.elements.evidence.files[0]
      const original = originals.find(f=>f.id===v.fileId)
      if (!file && !original && r.status==='待补证') throw Error('请引用合格原件或上传补证材料')
      if (file && original) throw Error('请取消引用后上传新件')
      const proof = file ? {dataURL:await readFile(file),name:file.name} :
        original ? {fileId:original.id,materialVersion:original.materialVersion} : {}
      return c.act(action,'alerts',r.id,{note:v.note,...proof})
    },title)
  })
  const canAppeal = r.status === '已办结' || r.referralPending
  const assigned = r.supplementRole==='管理员' ? source?.canManageTransport :
    r.supplementRole==='处置员' ? c.role==='处置员' && source?.destination===c.actorCompany : enterprise
  const followUp = source && r.status==='待补证' && !r.referralPending
    ? (assigned ? statement('explain','提交补证') : '')
    : enterprise
    ? (canAppeal ? statement('appeal', '申诉') : '') +
      (r.status !== '已办结' ? statement('explain', r.status==='待补证'?'提交补证':'补充说明') : '')
    : ''
  if (r.status === '已办结') {
    const reopen = () => perform('reopen', '重新核查', [note('新证据及重开依据')])
    return followUp + (office(c,'复核员',r) ? btn('重新核查', reopen) : '')
  }
  if (r.status === '复核中') {
    if (!office(c,'复核员',r)) return followUp || '请由复核员办理'
    return (
      followUp +
      btn('退回补证', () => process('return', '退回补证')) +
      (eligible ? btn('登记移送（模拟）', () => process('refer', '登记移送（模拟）')) : '') +
      btn('复核归档', () => process('close', '复核归档'), 'primary')
    )
  }
  if (source && r.status==='待补证' && !r.referralPending) return followUp || '等待企业补证'
  if (!office(c,'核查员',r)) return followUp || '请由核查员办理'
  const inspect = () =>
    perform('inspect', '提交核查', [
      note(r.referralPending ? '移送反馈及核查依据' : '现场核查记录及依据'),
    ])
  if (source && r.status==='待核查')
    return followUp + btn('开始核查',()=>c.act('beginInspection','alerts',r.id,{}),'primary')
  return followUp + btn('提交核查记录', inspect, 'primary')
}
