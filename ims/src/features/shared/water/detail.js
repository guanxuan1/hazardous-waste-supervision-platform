import { meteringHistory } from './metering.js'
import { waterKinds } from './sections'
import { waterRecord } from '../jurisdiction'
import { paperControls } from './papers.js'
import { btn, esc, fmt, kv, tag } from '../../../components/operations/ui.js'
import { approvedProfiles, editable, isManifest, missingFiles, nextStep } from './records.js'
import { documents, uploadFile } from './files.js'
import { displayName } from '../display'

export const fields = {
  id: '单据编号', status: '状态', company: '产废企业', companyId: '企业编号', zone: '辖区', address: '收运地址',
  creditCode: '统一社会信用代码', procedures: '环保手续', permit: '批复文号', permitNo: '排污证编号',
  permitExpiry: '排污证有效期至', waterTypes: '批复明细', dailyLimit: '日水量（吨）',
  profileId: '档案编号', profileVersion: '档案版本', approvedAt: '核准时间',
  destination: '处置企业', reference: '合同编号', start: '生效日期', expiry: '有效期至', items: '签订明细',
  explanation: '超量说明', parent: '关联单据', year: '计划年度', planLines: '年度计划明细',
  agreementId: '关联合同', waterType: '废水类别', planAmount: '该类年计划量（吨）',
  station: '收运站点', day: '预约日期', slot: '预约时段', amount: '申请量（吨）',
  requestedAt: '发起核查时间', authorized: '授权提交', workDay: '作业日期', workSlot: '作业时段',
  manifestNo: '联单号', batchNo: '批次号', tripNo: '车次号', stopIndex: '站序', plate: '车牌', driver: '驾驶员',
  estimatedVolume: '本站预计体积（m³）', volumeSource: '预计体积依据', volumeChecked: '派车罐容校验',
  pickupStage: '收运进度', acceptedAt: '接单时间', arrivedAt: '到站时间',
  verifiedType: '现场核实类别', verifiedAmount: '现场核验量（吨）', verifiedDay: '核验日期', verifiedSource: '现场计量来源',
  siteDifference: '现场偏差（吨）', differenceReason: '偏差原因', handoverAgent: '企业经办人',
  handoverAt: '核量时间', handoverDecision: '企业意见', handoverBasis: '意见依据', handoverAlert: '交接异议', handoverReview: '异议办理进度',
  collected: '本站实测收运量（吨）', collectDay: '收运日期', collectSource: '收运计量来源',
  receiveId: '接收编号', received: '整车实收量（吨）', receiveDay: '接收日期', receiveSource: '到厂称重凭证',
  receipt: '回执编号', disposeDay: '处理日期', disposed: '整车处理量（吨）', discharge: '排放情况',
  destinationAfter: '处理去向', billingAmount: '本站对账量（吨）', billing: '对账状态', billingId:'对账编号',
  filedAt: '备案时间', filingReceipt: '备案回执', submissionReceipt: '提交回执', submittedAt: '提交时间',
  dueDay: '反馈期限', transferDueDay: '转运期限', recipient: '当前接收方',
  returnReason: '办理意见', returnItems: '补正项目', note: '说明',
}

export function caption(key, kind) {
  if (key === 'amount' && kind === 'annual') return '年度计划合计（吨）'
  if (key === 'id' && kind === 'pickup') return '收运申请号'
  if (key === 'note' && kind === 'closure') return '注销原因'
  return fields[key]
}

export function value(r, key) {
  const v = r[key]
  if (v == null || v === '') return ''
  if ((key === 'manifestNo' && v === r.id) || (key === 'agreementId' && v === r.parent) ||
      (key === 'verifiedAmount' && r.collected != null) || (key === 'verifiedSource' && v === r.collectSource) ||
      (key === 'verifiedType' && v === r.waterType) ||
      (key === 'waterType' && (r.items?.length || r.planLines?.length || r.waterTypes?.length))) return ''
  if (key === 'volumeChecked') return v ? '已核对' : '未登记罐容，仅核载'
  if (key === 'company' || key === 'destination') return displayName(v)
  if (typeof v === 'boolean') return v ? '是' : '否'
  if (key === 'planLines') return v.map(l => [l.waterType,
    l.amount == null ? '计划量待填' : '计划 ' + l.amount + ' 吨',
    l.limit != null && '批复 ' + l.limit + ' 吨', l.contractAmount != null && '签订 ' + l.contractAmount + ' 吨',
    l.overLimit && '超过批复量', l.overContract && '超过签订量'].filter(Boolean).join(' · ')).join('；')
  if (key === 'procedures') return v.join('、')
  if (key === 'items' || key === 'waterTypes') return v.map((item) => {
    const approved = item.limit == null ? '' : '批复 ' + fmt(item.limit) + ' 吨/年'
    const signed = item.contractAmount == null ? '' : '签订 ' + fmt(item.contractAmount, 4) + ' 吨/年'
    return [item.waterType, approved, signed].filter(Boolean).join(' ')
  }).join('；')
  return v
}

function pairs(r, driver = false, summary = false) {
  const hidden = driver ? ['billingAmount','billing'] : []
  if (summary) hidden.push('id', 'status')
  return Object.keys(fields).filter(k => !hidden.includes(k) && value(r, k) !== '').map(k => [
    k === 'id' && isManifest(r) && (!r.manifestNo || r.manifestNo === r.id) ? '联单号（同收运申请号）' : caption(k, r.kind),
    value(r, k),
  ])
}

function relationships(c, r, parent) {
  const allowed = waterKinds(c.current ?? c.role)
  const rows = c.data.dossiers.filter(row => allowed.includes(row.kind))
  const open = (label, item) => btn(esc(label + ' · ' + item.id), () => waterDetail(c, item), 'compact')
  const links = parent && allowed.includes(parent.kind) ? [open('查看上游单据', parent)] : []
  for (const item of rows) {
    if (item === parent || item.id === r.id) continue
    if (item.id === r.linkedPickup || item.linkedPickup === r.id || item.id === r.agreementId || item.id === r.profileId || item.parent === r.id ||
        (item.kind === 'agreement' && item.profileId === r.id)) links.push(open(item.kind === 'pickup' ? isManifest(item) ? '收水联单' : '收运申请' : item.name, item))
  }
  return links.length ? '<h3>关联单据</h3><div class="flex">' + links.join('') + '</div>' : ''
}

export function waterDetail(c, row) {
  const r = waterRecord(c, row)
  const back = () => waterDetail(c, r)
  const driver = c.role === '驾驶员'
  const data = pairs(r, driver, true)
  const parent = c.data.dossiers.find((p) => p.id === r.parent)
  const profile = approvedProfiles(c.data.dossiers).get(r.company)
  if (r.evidence) {
    data.push(['证据状态', r.evidence.closed ? '已闭环' : '待闭环'])
    if (r.evidence.missing?.length) data.push(['待补齐或核实',r.evidence.missing.join('、')])
  }
  const trace = isManifest(r) ? btn('溯源球', () => {
    c.close()
    c.go('traceability/' + r.id)
  }, 'compact') : ''
  const attachmentLabel = r.files?.length ? '附件 · ' + r.files.length :
    (r.evidence?.photo || r.evidence?.proofAt) ? '已有凭证，当前账号无可查看附件' : '附件 · 0'
  const historyLabel = r.legacyPickup && isManifest(r) ? tag('历史联单') : ''
  const events = (r.events || []).map((e) => [e.action, [e.time, e.organization, e.role, e.account, e.note].filter(Boolean).join(' · ')])
  const upload = editable(r) && !r.requestedAt && c.can('企业经办人') && ['filing','agreement','annual'].includes(r.kind)
    ? btn('上传材料', () => uploadFile(c, r, profile)) : ''
  const missing = editable(r) ? missingFiles(r, profile) : []
  const history = [...(r.submissions || [])].reverse().map((v) =>
    '<details class="ww-version"><summary>' + esc(v.submissionReceipt) + ' · ' + esc(v.submittedAt) + '</summary>' +
    kv(pairs(waterRecord(c, v), driver)) + documents(c, v, back, false) + '</details>').join('')
  const title = { pickup: isManifest(r) ? '收水联单' : '收运申请', filing:'入驻与报备', agreement:'转移合同', annual:'年度转移计划', closure:'企业注销' }
  c.modal((title[r.kind] || r.name) + ' · ' + r.id,
    '<div class="flex">' + tag(r.status) + historyLabel + '<strong>' + esc(nextStep(r)) + '</strong>' + trace + paperControls(c, r, back) + '</div>' +
    kv(data) + (r.kind === 'pickup' ? meteringHistory(c,r) : '') + relationships(c, r, parent) +
    '<div class="bar"><h3>' + attachmentLabel + '</h3>' + upload + '</div>' +
    (missing.length ? '<small class="ww-warn">待上传 ' + esc(missing.join('、')) + '</small>' : '') +
    documents(c, r, back) + (history ? '<h3>历次提交</h3>' + history : '') +
    '<h3>办理记录</h3>' + (events.length ? kv(events) : '<small>暂无办理记录</small>'))
}
