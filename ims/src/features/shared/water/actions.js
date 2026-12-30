import { classify, permit, permitControls, waterReceipt, reconcile, evidenceFile } from '../../workspace/regulation.js'
import { btn, link } from '../../../components/operations/ui.js'
import { dispatchActions } from './dispatchChanges.js'
import { meteringActions } from './metering.js'
import { materialActions } from './materials.js'
import { reportable, reportTransport } from './transport.js'
import { editable } from './records.js'
import { editSheet, processSheet } from './forms.js'
import { uploadFile } from './files.js'

export function actions(c, r, profile, manifest) {
  const items = []
  const add = (label, open, style = '') => items.push(btn(label, open, 'compact ' + style))
  const act = (key, title, style = '') => add(title, () => processSheet(c, r, key, title), style)
  const result = () => '<div class="ww-actions">' + items.join('') + '</div>'
  const pickup = r.kind === 'pickup'
  const enterprise = c.can('企业经办人')
  const operator = c.can('处置员')
  const contract = r.kind === 'agreement'
  const pending = r.status === '待定性暂存/核查'
  const checking = pickup && r.status === '草稿' && !!r.requestedAt
  const center = r.status === '处理中心确认'
  const lead = !r.stopIndex || r.stopIndex === 1
  const measured = (r.pickupStage === '已核验' && r.verifiedAmount != null) || r.collected != null

  if (pickup && enterprise && measured && !r.handoverAlert &&
      !['已确认','待企业确认','对账待核实','待更正'].includes(r.billing)) {
    if (!r.handoverAt) act('confirmHandover','认可实测量','primary')
    act('disputeHandover','提出水量异议')
  }
  if (r.status === '已接收') {
    if (operator) {
      if (!r.meteringVersion && !r.receipt && r.disposed == null && lead) add('登记处理结果', () => waterReceipt(c, r), 'primary')
      else if (!r.meteringVersion && r.disposed != null && !r.evidence?.proofAt && lead) add('回传处置凭证', () => evidenceFile(c, r, '处置凭证'), 'primary')
      else if (r.billing === '对账待核实') act('reviewBill','核实对账异议','primary')
      else if (r.receipt && r.evidence?.closed && !['待企业确认','已确认'].includes(r.billing)) add('发起对账', () => reconcile(c, r), 'primary')
    }
    if (enterprise && r.billing === '待企业确认') {
      add('确认对账', () => reconcile(c, r), 'primary')
      act('disputeBill','提出对账异议')
    }
  }
  if (pickup && c.role === '驾驶员' && reportable(r))
    add('上报异常', () => reportTransport(c,r))
  if (r.legacyPickup && ['已接收','转移中'].includes(r.status) && c.role === '驾驶员' && !r.evidence?.photo)
    add('补传现场影像', () => evidenceFile(c, r, '现场影像'), 'primary')
  if (enterprise) {
    if (r.kind === 'closure' && c.role === '企业经办人' && c.current?.type !== 'company') return result()
    if (editable(r) && !checking) {
      add(r.status === '退回修改' ? '补正' : '编辑', () => editSheet(c, r.kind, r), r.status === '退回修改' ? 'primary' : '')
      if (['filing','agreement','annual'].includes(r.kind)) add('上传材料', () => uploadFile(c, r, profile))
    }
    if (r.status === '草稿') {
      if (!pickup || r.evidence?.permitted) act('submit', pickup ? '确认提交' : '提交', 'primary')
      else if (!checking) act('requestCheck', '发起核查', 'primary')
    }
    if (r.status === '待确认时段') {
      act('confirmSlot', '确认时段', 'primary')
      act('declineSlot', '继续协商')
    }
    if (r.status === '审核中' || center || pending || checking || r.status === '待确认时段') act('withdraw', '撤回')
    if (r.status === '合同有效') {
      add('从合同建计划', () => editSheet(c, 'annual', {parent:r.id, company:r.company}))
      act('cancel', '申请合同注销')
    }
  }
  const legacy = !r.workflowVersion && ['待转移', '转移中', '已接收'].includes(r.status)
  if (pickup && c.can('审批员') && (pending || checking || center || legacy)) {
    if (!r.evidence?.determined) add('核查定性', () => classify(c, r), 'primary')
    else if (!r.evidence?.permitted) add('核验资质', () => permit(c, r), 'primary')
    if ((checking || (pending && r.resumeStatus === '草稿')) && !r.evidence?.permitted)
      act('returnPickup', '退回补正')
  }
  if ((r.status === '审核中' && c.can('审批员')) || (center && operator && r.taskRole !== '审批员')) {
    act('approve', pickup ? '受理收运' : contract ? '确认签约' : r.kind === 'closure' ? '批准注销' : '审核通过', 'primary')
    if (pickup) act('reply','提出其他时段')
    act('reject', pickup ? '拒收' : contract ? '拒签' : '退回')
  }
  if (r.status === '注销待确认' && operator) {
    if (r.pendingPickups?.length) items.push('<span class="ww-warn">尚有 '+r.pendingPickups.length+' 单未结清</span>')
    else act('closeContract', '确认注销', 'primary')
    act('retain', '驳回')
  }
  if (r.status === '待调度' && !r.adjustmentBlocked && (r.canDispatch || c.role === '演示管理员' || (c.role === '调度员' && !c.current?.companyId))) {
    act('dispatchPickup', '确认派车', 'primary')
  }
  if (r.status === '待转移' && c.can('驾驶员') && !r.waitingForStop && !r.routeNotice && r.taskRole !== '审批员') {
    if (r.pickupStage === '待接单') act('acceptPickup', '确认接单', 'primary')
    else if (r.pickupStage === '已接单') act('arrivePickup', '确认到达', 'primary')
    else if (r.meteringVersion) { /* 现场步骤由 meteringActions 生成。 */ }
    else if (r.pickupFlowVersion >= 2 && r.pickupStage === '已到达') act('verifyPickup', '核验类别与水量', 'primary')
    else if (!r.evidence?.photo) add('上传现场影像', () => evidenceFile(c, r, '现场影像'), 'primary')
    else if (!r.tripNo || r.handoverAt) act('collect', '确认收水', 'primary')
  }
  if (!r.meteringVersion && r.status === '转移中' && operator && lead && r.tripReady !== false) act('receive', '确认整车接收', 'primary')
  if (pickup) items.push(dispatchActions(c,r), meteringActions(c,r))
  items.push(materialActions(c,r))
  if (pickup) items.push(permitControls(c,r))
  if (manifest) items.push(link('查看申请', 'water/' + r.id, 'compact ghost'))
  return result()
}
