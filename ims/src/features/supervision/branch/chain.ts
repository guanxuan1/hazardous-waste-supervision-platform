import type { Registration } from '../../../../../frontend/src/components/account/registrationApi'
import type { Row } from '../api/supervision.api'
import { applications, type Application } from '../../workspace/water-tasks'
import { stationStep } from '../../shared/water/records.js'

type Entry = Pick<Registration, 'id' | 'kind' | 'status' | 'company' | 'companyId' | 'zone' | 'submittedAt' | 'reviewedAt'>
type Attachment = { purpose: string; task?: string; sha256?: string; time?: string; receipt?: string; received?: number }
type Document = Application & {
  companyId?: string; parent?: string; profileId?: string; profileVersion?: number; effective?: boolean
  agreementId?: string; year?: string; returnReason?: string; submissionReceipt?: string
  requestedAt?: string; repliedAt?: string; workSlot?: string; plate?: string; driver?: string
  pickupStage?: string; pickupFlowVersion?: number; meteringVersion?: number; acceptedAt?: string; arrivedAt?: string
  waterType?: string; verifiedType?: string; verifiedAmount?: number; verifiedAt?: string; verifiedSource?: string
  collectType?: string; collected?: number; collectDay?: string; collectSource?: string
  receiveType?: string; received?: number; receiveDay?: string; receiveSource?: string
  disposed?: number; disposedAt?: string; files?: Attachment[]
  tripNo?: string; receiveId?: string; handoverAt?: string; billingAmount?: number
  disposeDay?: string; discharge?: string; destinationAfter?: string
  billHistory?: { state: string; receipt?: string; amount?: number; time?: string }[]
  evidence?: { determined?: boolean; permitted?: boolean; proofAt?: string; preflight?: string[]; missing?: string[] }
}
export type ChainStep = {
  title: string
  owner: string
  state: 'done' | 'current' | 'pending' | 'blocked' | 'unknown'
  detail: string
  id?: string
  kind?: string
}

const enterprise = '企业经办人', branch = '审批员', center = '处置员', driver = '驾驶员'
const steps = [
  ['企业注册', enterprise], ['环保审核', branch], ['基本信息报备', enterprise], ['合同签订', enterprise],
  ['年度计划审批', branch], ['收运申请', enterprise], ['受理与派车', '产业中心'],
  ['司机接单', driver], ['到达现场', driver], ['核验废水类别与水量', driver], ['上传现场影像', driver],
  ['运输', driver], ['整车接收', center], ['处理登记', center], ['处置凭证与回执', center], ['企业确认对账', enterprise],
]
const info = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
const profile = (r: Document) => r.kind === 'filing' || r.kind === 'change'
const unique = <T>(items: T[]) => items.length === 1 ? items[0] : undefined
const mass = (n?: number) => n != null && Number.isFinite(n) ? n + ' 吨' : undefined
const isEntry = (r: Entry | Application): r is Entry => ['新企业注册', '存量认领', '找回密码'].includes(r.kind)

// Resolve the exact upstream version, even if a newer company filing has already superseded it.
// Downstream fan-out requires an explicit selection. Never take a sibling's weights or receipt.
function documents(row: Entry | Document, dossiers: readonly Row[]) {
  const rows: Document[] = applications([...dossiers]).filter((item: Document) =>
    item.zone === row.zone && item.company === row.company &&
    (!item.companyId || !row.companyId || item.companyId === row.companyId))
  const byId = (id?: string) => id ? unique(rows.filter(item => item.id === id)) : undefined
  let filing: Document | undefined, agreement: Document | undefined, annual: Document | undefined, pickup: Document | undefined
  let multiple = 0
  if (isEntry(row)) {
    const matches = rows.filter(item => item.kind === 'filing' && item.companyId && item.companyId === row.companyId)
    if (matches.length > 1) multiple = 3
    else filing = unique(matches)
  } else if (profile(row)) filing = row
  else if (row.kind === 'agreement') agreement = row
  else {
    if (row.kind === 'pickup') pickup = row
    const plan = pickup ? byId(pickup.parent) : row
    if (plan?.kind === 'annual' && (!pickup?.agreementId || !plan.parent || pickup.agreementId === plan.parent)) annual = plan
    const contract = byId(annual?.parent || pickup?.agreementId)
    if (contract?.kind === 'agreement') agreement = contract
  }
  if (!filing && !isEntry(row)) {
    const ids = [row.profileId, annual?.profileId, agreement?.profileId].filter(Boolean)
    const report = byId(ids[0])
    if (report && profile(report) && ids.every(id => id === report.id) &&
      (!agreement?.profileVersion || !report.profileVersion || agreement.profileVersion === report.profileVersion))
      filing = report
  }

  const child = (step: number, matches: Document[]) => {
    if (matches.length > 1) multiple = step
    return unique(matches)
  }
  if (filing && (isEntry(row) || profile(row)))
    agreement = child(4, rows.filter(item => item.kind === 'agreement' && item.profileId === filing.id &&
      (!filing.profileVersion || !item.profileVersion || item.profileVersion === filing.profileVersion)))
  if (agreement && (isEntry(row) || profile(row) || row.kind === 'agreement'))
    annual = child(5, rows.filter(item => item.kind === 'annual' && item.parent === agreement.id))
  if (annual && !pickup)
    pickup = child(6, rows.filter(item => item.kind === 'pickup' && item.parent === annual.id &&
      (!item.agreementId || !annual.parent || item.agreementId === annual.parent)))
  return { filing, agreement, annual, pickup, multiple }
}

function set(step: ChainStep, state: ChainStep['state'], detail: string, owner = step.owner) {
  Object.assign(step, { state, detail, owner })
}

export function branchChain(row: Application | Entry, dossiers: readonly Row[], registrations: readonly Entry[] = []): ChainStep[] {
  if (!['新企业注册', '存量认领', 'filing', 'change', 'agreement', 'annual', 'pickup'].includes(row.kind)) return []
  const chain: ChainStep[] = steps.map(([title, owner]) => ({ title, owner, state: 'pending', detail: '待前序环节完成' }))
  const { filing, agreement, annual, pickup, multiple } = documents(row, dossiers)
  const companyId = (row as Document).companyId || filing?.companyId
  const registration = isEntry(row) ? row : unique(registrations.filter(r => r.kind === '新企业注册' &&
    r.status === '通过审核' && companyId && r.companyId === companyId && r.zone === row.zone && r.company === row.company))
  if (registration) {
    const r = registration
    for (const step of chain.slice(0, 2)) Object.assign(step, { id: r.id, kind: 'registration' })
    set(chain[0], 'done', info(r.kind, r.id, r.submittedAt))
    const passed = r.status === '通过审核', returned = r.status === '退回修改'
    set(chain[1], passed ? 'done' : r.status === '审核中' ? 'current' : 'blocked',
      info(r.status, r.reviewedAt, returned ? '请补正原申请' : ''), returned ? enterprise : branch)
    if (!passed) return chain
  } else {
    for (const step of chain.slice(0, 2)) set(step, 'unknown', '当前范围无关联入驻回执')
  }

  const records = [filing, agreement, annual]
  for (const [i, r] of records.entries()) {
    const step = chain[i + 2]
    if (!r) {
      if (multiple === i + 3) {
        set(step, 'unknown', '关联多份' + step.title + '单据，请选择具体原单')
        return chain
      }
      if (pickup || records.slice(i + 1).some(Boolean)) {
        set(step, 'unknown', '无可核对的上游原单')
        continue
      }
      set(step, 'current', ['待填报基本信息', '待签订转移合同', '待申报年度计划'][i], enterprise)
      return chain
    }
    Object.assign(step, { id: r.id, kind: r.kind })
    const detail = info(r.id, r.reference || r.year, r.status, r.submissionReceipt,
      r.effective === false ? '历史版本' : '', r.withdrawnAt ? '已撤回' : '')
    const historical = ['合同已到期', '合同注销', '注销待确认'].includes(r.status)
    if (r.status === '通过审核' || r.status === '合同有效' || (historical && pickup)) {
      set(step, 'done', detail)
      if (r.effective === false && !agreement && !annual && !pickup && !multiple) return chain
    } else {
      const owner = r.taskRole || (r.status === '审核中' ? branch : ['处理中心确认', '注销待确认'].includes(r.status) ? center : enterprise)
      const blocked = ['退回修改', '合同注销', '合同已到期'].includes(r.status)
      set(step, blocked ? 'blocked' : 'current', info(detail, r.returnReason, r.taskLabel), owner)
      return chain
    }
  }
  if (!pickup) {
    if (multiple === 6) set(chain[5], 'unknown', '关联多笔收运申请，请选择具体联单')
    else set(chain[5], 'current', '待申请收运')
  } else {
    const route = chain.slice(5)
    for (const step of route) Object.assign(step, { id: pickup.id, kind: pickup.kind })
    transport(pickup, route)
  }
  return chain
}

function transport(r: Document, route: ChainStep[]) {
  const [request, dispatch, accept, arrival, check, photo, trip, receive, receipt, proof, billing] = route
  const { evidence: e, status, pickupStage: stage, taskLabel, taskRole } = r
  const onSite = status === '待转移'
  const inTransit = status === '转移中'
  const received = status === '已接收'
  const departed = inTransit || received
  const confirmed = ['处理中心确认', '待确认时段', '待调度'].includes(status)
  const preflight = e?.preflight || []
  const requested = info(r.id, r.submissionReceipt, r.requestedAt)
  if (['退回修改', '已拒收', '已终止'].includes(status)) {
    set(request, 'blocked', info(requested, status, r.returnReason, status === '退回修改' ? '补正重提' : ''))
    return
  }
  // The environmental bureau no longer has a manual pickup-audit step. The
  // service still exposes preflight failures so a missing permit cannot be
  // mistaken for a ready-to-dispatch request.
  const submitted = !!r.requestedAt || status === '待定性暂存/核查' || confirmed || onSite || departed
  if (status === '草稿') {
    set(request, 'current', info(r.id, r.withdrawnAt ? '已撤回' : '', taskLabel || '发起收运申请'),
      taskRole === branch ? enterprise : taskRole || enterprise)
    return
  } else if (submitted) {
    if (e?.determined && e.permitted) set(request, 'done', info(requested, '已核定并核验资质'))
    else set(request, preflight.length ? 'blocked' : 'unknown', info(requested, preflight.join('、') || '等待系统资质校验'), '产业中心')
  } else {
    set(request, 'unknown', info(requested, status))
    return
  }
  if (!onSite && !departed) {
    set(dispatch, preflight.length ? 'blocked' : 'current',
      info(r.workDay, r.workSlot, r.repliedAt, preflight.join('、') || taskLabel || status),
      taskRole === branch ? dispatch.owner : taskRole || dispatch.owner)
    return
  }

  const assignment = info(r.tripNo || r.manifestNo, r.plate, r.driver, r.workDay, r.workSlot)
  if (r.plate && r.driver) set(dispatch, 'done', assignment)
  else set(dispatch, 'unknown', info(assignment, '缺少派车记录'))

  // Legacy manifests did not require accept, arrival, or a separate verification. Do not invent those events.
  const modern = (r.pickupFlowVersion ?? 0) >= 2 || !!r.tripNo
  const accepted = r.acceptedAt || r.events?.find(event => event.action === '驾驶员接单')?.time
  const arrived = r.arrivedAt || r.events?.find(event => event.action === '驾驶员到达')?.time
  const advance = (step: ChainStep, action: string) => {
    set(step, preflight.length ? 'blocked' : 'current', preflight.join('、') || action)
  }
  if (onSite && stage === '待接单') return advance(accept, '待驾驶员确认接单')
  if (accepted || stage === '已接单') set(accept, 'done', info(r.driver, accepted, '已接单'))
  else set(accept, 'unknown', '无接单记录')
  if (onSite && stage === '已接单') return advance(arrival, '待驾驶员确认到达')
  if (arrived || stage === '已到达') set(arrival, 'done', info(arrived, '已到达'))
  else set(arrival, 'unknown', '无到达记录')

  const type = modern ? r.verifiedType : r.collectType
  const quantity = modern ? r.verifiedAmount : r.collected
  const verified = type && type === r.waterType && mass(quantity)
  if (onSite && modern && stage === '已到达') return advance(check,
    r.meteringVersion ? '待' + stationStep(r).label : '待核验类别与水量')
  if (verified) set(check, 'done', info(type, mass(quantity), modern ? r.verifiedSource : r.collectSource,
    modern ? r.verifiedAt : r.collectDay))
  else if (modern || departed) {
    const mismatch = type && r.waterType && type !== r.waterType
    set(check, mismatch ? 'blocked' : 'unknown', info(type, mass(quantity), mismatch ? '类别不符' : '无完整核验记录'))
  }
  const files = (r.files || []).filter(file => file.task === r.id && file.sha256?.trim())
  const image = files.find(file => file.purpose === '现场影像')
  if (e?.photo ?? !!image) set(photo, 'done', info('现场影像已上传', image?.time))
  else if (onSite) return advance(photo, '待上传现场影像')
  else set(photo, 'unknown', '无本联单现场影像')
  if (onSite) {
    if (!modern) return advance(check, '待确认废水类别与收水量')
    if (verified && r.tripNo && !r.handoverAt) {
      set(check, 'current', info(type, mass(quantity), '待企业提交核量意见'), enterprise)
      return
    }
    if (verified) advance(trip, '待驾驶员确认收水发运')
    return
  }

  set(trip, 'done', info(inTransit ? '已发运，运输中' : '已送达', r.collectDay, mass(r.collected), r.collectSource))
  if (inTransit) {
    set(receive, 'current', info(r.destination, taskLabel || '待确认接收'), taskRole || center)
    return
  }
  if (mass(r.received)) set(receive, 'done', info(r.receiveId, r.receiveDay, mass(r.received), r.receiveSource))
  else set(receive, 'unknown', '无实际接收量')
  if (r.disposed == null) {
    set(receipt, 'current', '待登记处理结果')
    return
  }
  set(receipt, 'done', info(r.disposeDay || r.disposedAt, mass(r.disposed), r.discharge, r.destinationAfter))
  const uploadedAt = e?.proofAt ?? files.find(file => file.purpose === '处置凭证' &&
    file.receipt === r.receipt && file.received === r.received)?.time
  if (!uploadedAt || !r.receipt) {
    set(proof, 'current', info(r.receipt, '待上传对应处置凭证'))
    return
  }
  set(proof, 'done', info(r.receipt, uploadedAt))
  const last = r.billHistory?.at(-1)
  if (r.billing === '对账待核实') {
    set(billing, 'blocked', info(r.receipt, '核实对账异议'), center)
  } else if (e?.closed === false) {
    set(billing, 'blocked', e.missing?.join('、') || '待补证或复核', preflight.includes('关联异常待复核') ? '复核员' : center)
  } else if (r.billing === '已确认' || r.billing === '待企业确认') {
    const billed = r.collected ?? r.billingAmount
    if (billed == null || (r.billingAmount != null && billed !== r.billingAmount) ||
        (last && (last.receipt !== r.receipt || last.amount !== billed || last.state !== r.billing)))
      set(billing, 'blocked', '对账记录与当前回执不一致', center)
    else set(billing, r.billing === '已确认' ? 'done' : 'current', info(r.billing, r.receipt, mass(billed), last?.time))
  } else if (e?.closed) set(billing, 'current', r.billing === '待更正' ? '待重新发起对账' : '待处理中心发起对账', center)
  else set(billing, 'unknown', '缺少对账条件校验结果')
}
