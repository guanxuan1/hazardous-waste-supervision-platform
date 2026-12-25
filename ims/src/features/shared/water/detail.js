import { btn, esc, fmt, kv, saveBlob, tag } from '../../../components/operations/ui.js'
import { approvedProfiles, editable, missingFiles, nextStep } from './records.js'
import { documents, uploadFile } from './files.js'
import { batchIndex } from '../../traceability/batch-index.js'
import { addEvidence } from '../../traceability/batch-evidence.js'

export const fields = {
  id: '记录编号',
  name: '单据',
  status: '办理状态',
  company: '单位',
  zone: '辖区',
  date: '业务日期',
  street: '所属镇街',
  industry: '行业',
  process: '产水工艺',
  permit: '批复文号',
  objectClass: '监管对象分类',
  determinationBasis:'判定依据',
  waterType: '废水类别',
  destination: '处理中心',
  reference: '外部编号',
  expiry: '合同有效期',
  parent: '关联单据',
  year: '年度',
  pollutants: '主要污染物',
  limit: '批复年水量（吨）',
  amount: '计划或预约量（吨）',
  period: '月份',
  opening: '期初（吨）',
  generated: '产生（吨）',
  closing: '期末（吨）',
  water: '用水（m³）',
  power: '用电（kWh）',
  day: '业务发生日',
  slot: '时段',
  precautions: '特性与注意事项',
  carrier: '承运单位',
  licence: '运输证号',
  plate: '车牌',
  driver: '驾驶员',
  pickupStage: '驾驶员进度',
  acceptedAt: '接单时间',
  arrivedAt: '到达时间',
  verifiedType: '现场核验废水类别',
  verifiedAmount: '现场核验水量（吨）',
  verifiedDay: '现场计量日期',
  verifiedSource: '现场计量依据',
  verifiedAt: '现场核验时间',
  verifiedBy: '现场核验账号',
  collectType: '现场核实废水类别',
  receiveType: '接收核实废水类别',
  collected: '已收运（吨）',
  received: '已接收（吨）',
  collectDay: '收运日',
  receiveDay: '接收日',
  collectBy: '收运账号',
  receiveBy: '接收账号',
  collectSource: '收运依据',
  receiveSource: '接收依据',
  method: '处理方式',
  outfall: '排口及去向',
  treated: '处理（吨）',
  discharged: '排放（吨）',
  reuse: '回用（吨）',
  loss: '其他及损耗（吨）',
  lab: '检测单位',
  indicator: '检测指标',
  reading: '检测值',
  unit: '计量单位',
  companyId: '企业编号',
  address: '企业地址',
  creditCode: '统一社会信用代码',
  legalPerson: '法定代表人',
  contact: '联系人',
  phone: '联系电话',
  acceptance: '验收文号',
  permitNo: '排污证编号',
  permitExpiry: '排污证到期时间',
  procedures: '环保手续',
  waterTypes: '批复明细',
  dailyLimit: '日水量（吨）',
  profileId: '档案编号',
  profileVersion: '档案版本',
  effective: '当前生效',
  approvedAt: '核准时间',
  historical: '是否补录',
  signedDay: '签订日期',
  contractType: '签订类型',
  start: '合同开始日期',
  items: '签订明细',
  contractAmount: '签订水量（吨/年）',
  explanation: '超量说明',
  monthAmount: '月申报量（吨）',
  agreementId: '合同单号',
  manifestNo: '联单号',
  batchNo: '全链批次号',
  inboundNo: '外部入库单号',
  settlementNo: '外部结算单号',
  declarationBasis: '申报依据',
  requestedAt: '核查申请时间',
  workDay: '作业日期',
  workSlot: '作业时段',
  repliedAt: '中心回复时间',
  remindedAt: '上次催单时间',
  reminderCount: '催单次数',
  receipt: '处理回执',
  disposed: '处理水量（吨）',
  billing: '对账状态',
  indicators: '检测明细',
  cma: '原件带 CMA 章',
  cmaChecked: '已核对 CMA 章',
  filedAt: '备案时间',
  filingReceipt: '备案回执',
  submissionReceipt: '提交回执',
  submittedAt: '提交时间',
  dueDay: '反馈期限',
  transferDueDay: '转运期限',
  recipient: '当前接收方',
  returnReason: '退回原因',
  returnItems: '补正项目',
  note: '说明',
}


export function caption(key, kind) {
  if (key === 'limit' && kind === 'quality') return '对照值'
  if (key === 'day') return kind === 'pickup' ? '预约日' : '检测日'
  if (key === 'note' && kind === 'change') return '变更原因'
  if (key === 'reference') return kind === 'quality' ? '报告编号' : '合同编号'
  return fields[key]
}

export function value(r, key) {
  const v = r[key]
  if (v == null || v === '') return ''
  if (typeof v === 'boolean') return v ? '是' : '否'
  if (key === 'contractAmount') return fmt(v, 4)
  if (key === 'procedures') return v.join('、')
  if (key === 'indicators') return v.map((i) => [
    i.indicator, i.reading == null ? '未测' : i.reading, i.unit,
    i.limit == null ? '' : '对照值 ' + i.limit, i.remark,
  ].filter((item) => item !== '' && item != null).join(' ')).join('；')
  if (key === 'items' || key === 'waterTypes') return v.map((item) => {
    const approved = item.limit == null ? '' : '批复 ' + fmt(item.limit) + ' 吨/年'
    const signed = item.contractAmount == null ? '' : '签订 ' + fmt(item.contractAmount, 4) + ' 吨/年'
    return [item.waterType, approved, signed].filter(Boolean).join(' ')
  }).join('；')
  return v
}

function pairs(r) {
  return Object.keys(fields).filter((k) => value(r, k) !== '').map((k) => [caption(k, r.kind), value(r, k)])
}

function compare(r, parent) {
  if (r.kind !== 'change' || !parent) return ''
  const keys = ['creditCode','legalPerson','street','contact','phone','address','industry','process','procedures',
    'permit','acceptance','permitNo','permitExpiry','waterTypes','dailyLimit']
  const differences = keys.filter((k) => value(r, k) !== value(parent, k))
  return '<h3>变更前后对照 · ' + esc(parent.id) + '</h3>' + (differences.length
    ? kv(differences.map((k) => [fields[k], (value(parent, k) || '未填') + ' → ' + (value(r, k) || '未填')]))
    : '<small>档案字段未变化，请核对附件与变更原因。</small>')
}

function relationships(c, r, parent) {
  const rows = c.data.dossiers
  const open = (label, item) => btn(esc(label + ' · ' + item.id), () => waterDetail(c, item), 'compact')
  const links = parent ? [open('查看上游单据', parent)] : []
  for (const item of rows) {
    if (item === parent || item.id === r.id) continue
    if (item.id === r.agreementId || item.id === r.profileId || item.parent === r.id ||
        (item.kind === 'agreement' && item.profileId === r.id)) links.push(open(item.name, item))
  }
  return links.length ? '<h3>关联单据</h3><div class="flex">' + links.join('') + '</div>' : ''
}

export function waterDetail(c, r) {
  const back = () => waterDetail(c, r)
  const data = pairs(r)
  const parent = c.data.dossiers.find((p) => p.id === r.parent)
  const profile = approvedProfiles(c.data.dossiers).get(r.company)
  if (r.policy) data.push(['适用规则',r.policy.route + ' · ' + r.policy.version],['模板',r.policy.template],['留存',r.policy.retention])
  if (r.evidence) data.push(['证据状态', r.evidence.closed ? '已闭环' : '待闭环'])
  const batchRefs = Object.entries(r.batchLinks || {}).filter(([, refs]) => refs.length)
    .map(([name, refs]) => [name, refs.join(' · ')])
  if (r.batchHash) batchRefs.push(['批次号摘要', r.batchHash])
  const trace = r.batchNo ? btn('查看溯源图谱', () => {
    c.close()
    c.go('traceability/' + r.batchNo)
  }) : ''
  const events = (r.events || []).map((e) => [e.action, [e.time, e.organization, e.role, e.account, e.note].filter(Boolean).join(' · ')])
  const download = () => saveBlob(r.name + '-' + r.id + '.txt',
    '\ufeff本地演示 · ' + r.id + '\n' + [...data, ...batchRefs, ['下一步', nextStep(r)], ...events].map((pair) => pair.join('　')).join('\n'))
  const upload = editable(r) && c.can('企业经办人')
    ? btn('添加佐证', () => uploadFile(c, r, profile))
    : ['monthly', 'outlet', 'pickup'].includes(r.kind) && c.can('处置员', r.kind === 'outlet' ? '处置员' : '企业经办人')
      ? btn('添加佐证', () => addEvidence(r, c, 'dossiers')) : ''
  const missing = editable(r) ? missingFiles(r, profile) : []
  const history = [...(r.submissions || [])].reverse().map((v) =>
    '<details class="ww-version"><summary>' + esc(v.submissionReceipt) + ' · ' + esc(v.submittedAt) + '</summary>' +
    kv(pairs(v)) + documents(c, v, back, false) + '</details>').join('')
  c.modal(r.name + ' · ' + r.id,
    '<div class="flex">' + tag(r.status) + '<strong>' + esc(nextStep(r)) + '</strong>' + btn('下载单据', download) + trace + '</div>' +
    batchIndex(c, r, true) + compare(r, parent) + kv(data) + relationships(c, r, parent) +
    '<div class="bar"><h3>附件 · ' + (r.files || []).length + '</h3>' + upload + '</div>' +
    (missing.length ? '<small class="ww-warn">待上传 ' + esc(missing.join('、')) + '</small>' : '') +
    documents(c, r, back) + (history ? '<h3>历次提交</h3>' + history : '') +
    '<h3>办理记录</h3>' + (events.length ? kv(events) : '<small>暂无办理记录</small>'))
}
