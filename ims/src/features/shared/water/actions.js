import { classify, permit, waterReceipt, reconcile, evidenceFile } from '../../workspace/regulation.js'
import { btn, link } from '../../../components/operations/ui.js'
import { editable } from './records.js'
import { editSheet, processSheet } from './forms.js'
import { waterDetail } from './detail.js'
import { uploadFile } from './files.js'
import { openWaterHub } from './hub'

export function actions(c, r, profile, manifest) {
  const items = []
  const add = (label, open, style = '') => items.push(btn(label, open, 'compact ' + style))
  const act = (key, title, style = '') => add(title, () => processSheet(c, r, key, title), style)
  add('详情', () => waterDetail(c, r))
  if (manifest) {
    items.push(link('查看申请', 'water/' + r.id, 'compact ghost'))
    return '<div class="ww-actions">' + items.join('') + '</div>'
  }

  const pickup = r.kind === 'pickup'
  const pending = r.status === '待定性暂存/核查'
  const checking = pickup && r.status === '草稿' && !!r.requestedAt
  const center = r.status === '处理中心确认'
  const dispatcher = pickup && c.role === '调度员' && r.mine && c.current?.companyId &&
    c.current.companyId === r.destinationId && c.actorCompany === r.destination
  if (c.can('企业经办人')) {
    if (editable(r) && !checking) {
      add('编辑', () => editSheet(c, r.kind, r), r.status === '退回修改' ? 'primary' : '')
      add('附件', () => uploadFile(c, r, profile))
    }
    if (r.status === '草稿') {
      if (!pickup || r.evidence?.permitted) act('submit', '提交', 'primary')
      else if (!checking) act('requestCheck', '发起核查', 'primary')
      if (!r.submission && !r.requestedAt) act('delete', '删除草稿', 'ghost')
    }
    if (r.status === '审核中' || center || pending || checking) act('withdraw', '撤回')
    if (pickup && (pending || center || (checking && !r.evidence?.permitted))) act('remind', '催单')
    if (r.status === '合同有效') act('cancel', '申请注销')
  }
  const legacy = !r.workflowVersion && ['待转移', '转移中', '已接收'].includes(r.status)
  if (pickup && c.can('审批员') && (pending || checking || center || legacy)) {
    if (!r.evidence?.determined) add('核查定性', () => classify(c, r), 'primary')
    else if (!r.evidence?.permitted) add('核验资质', () => permit(c, r), 'primary')
  }
  if ((r.status === '审核中' && c.can('审批员')) || (center && (c.can('处置员') || dispatcher) && r.taskRole !== '审批员')) {
    if (!dispatcher) act('reject', '退回')
    if (pickup) act('reply', '回复作业时间', r.workDay ? '' : 'primary')
    act('approve', pickup ? '受理派车' : '确认通过', pickup && !r.workDay ? '' : 'primary')
  }
  if (r.status === '注销待确认' && c.can('处置员')) {
    act('retain', '保留合同')
    act('closeContract', '确认注销', 'primary')
  }
  if (r.status === '待转移' && c.can('驾驶员') && r.taskRole !== '审批员') {
    if (r.pickupStage === '待接单') act('acceptPickup', '确认接单', 'primary')
    else if (r.pickupStage === '已接单') act('arrivePickup', '确认到达', 'primary')
    else if (r.pickupFlowVersion === 2 && r.pickupStage === '已到达') act('verifyPickup', '核验类别与水量', 'primary')
    else {
      add('上传现场影像', () => evidenceFile(c, r, '现场影像'), r.evidence?.photo ? '' : 'primary')
      if (r.evidence?.photo) act('collect', '确认收水', 'primary')
    }
  }
  if (r.status === '转移中' && c.can('处置员')) act('receive', '确认接收', 'primary')
  if (r.status === '已接收') {
    if (c.can('处置员')) {
      if (!r.receipt) add('登记处理回执', () => waterReceipt(c, r), 'primary')
      else if (!r.evidence?.proofAt) add('回传处置凭证', () => evidenceFile(c, r, '处置凭证'), 'primary')
      else if (r.evidence.closed && !['待企业确认', '已确认'].includes(r.billing)) add('发起对账', () => reconcile(c, r), 'primary')
    }
    if (c.can('企业经办人') && r.billing === '待企业确认') add('确认对账', () => reconcile(c, r), 'primary')
  }
  if (pickup && !editable(r) && !pending) add('核对证据', () => openWaterHub('evidence', r.id), 'ghost')
  return '<div class="ww-actions">' + items.join('') + '</div>'
}
