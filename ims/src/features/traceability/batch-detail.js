import { btn, esc, icon, kv, tag } from '../../components/operations/ui.js'
import { field, ghost, listHistory, note } from '../shared/record-controls.js'
import { traceModel } from './trace-model.js'
import { batchIndex } from './batch-index.js'
import { batchOps, canLinkManifest, linkManifest } from './batch-actions.js'
import { addEvidence, attachments, exportEvidence, quantities } from './batch-evidence.js'

export function batchDetail(id, c) {
  const b = c.data.batches.find((x) => x.id === id)
  if (!b) return c.toast('未找到批次')
  const contracts = c.data.contracts.filter(
    (x) => x.company === b.company && (!b.destination || b.destination === x.destination),
  )
  const issues = c.data.alerts.filter((r) => r.batch === id)
  const correct = () =>
    c.form(
      '更正签收记录',
      [
        field('received', '更正后签收量（吨）', 'number', b.received, {
          min: 0.001,
          step: 0.001,
          hint: '原始记录保留，旧回执失效，需重新登记处置。',
        }),
        note('更正依据'),
      ],
      (v) => c.act('correct', 'batches', id, v),
      '确认更正',
    )
  const demo = c.demoPc && b.demoBatch
  const extra = (canLinkManifest(c) ? btn('关联联单', () => linkManifest(b, c)) : '') +
    (b.received != null && c.can('处置员') ? btn('更正签收', correct) : '') + btn('导出证据清单', () => exportEvidence(b))
  c.modal(
    '批次溯源　' + b.id,
    `<div class="bar"><h3>${esc(b.company)}</h3>${tag(b.status)}</div>
 ${batchIndex(c, b, c.page === 'traceability')}
 ${kv([
   ['监管对象分类',b.objectClass||'待补判'],
   ['判定依据',b.determinationBasis||b.declarationBasis],
   ['适用规则',b.policy ? b.policy.route+' · '+b.policy.version:'待定性暂存/核查'],
   ['派车前待补',b.evidence?.preflight?.join('、')||'无'],
   ['产废点', b.site],
   ['暂存点', b.storage],
   ['废物类别', b.waste],
   ['废物代码', b.code],
   ['同企业合同参考', contracts.map((r) => r.id).join(' · ')],
   ['电子联单', b.manifest],
   ['运送车辆', b.plate],
   ['驾驶员', b.driver],
   ['接收单位', b.destination || b.demoBooking?.destination],
   [b.demoBooking ? '预约意向' : '预约时段', b.slot || b.demoBooking?.slot],
   ...(b.demoBatch ? [['演练数据', '东莞模拟 · 非实测'], ['五源有效', (b.evidence?.validSources ?? 0) + ' / 5'],
      ['对账状态', b.billing || '待发起']] : []),
   ['处置方式', b.method],
   ['处置回执', b.receipt],
 ])}
 ${quantities(b)}
 <div class="flex">${batchOps(b, c, true)}${btn('全过程校验', () => traceModel(c, id))}${demo ? '' : extra}</div>
 ${demo ? '<details><summary>更多操作</summary><div class="flex">'+extra+'</div></details>' : ''}
 ${issues.map((r) => `<div class="bar hint"><span>${esc(r.type)}　${esc(r.id)}　${tag(r.status)}</span>${ghost('进入核查', () => c.alert(r))}</div>`).join('')}
 <div class="bar"><h3>原始凭证（${b.files?.length || 0}）</h3>${c.can('企业经办人', '驾驶员', '处置员', '核查员', '调度员') ? btn(icon('Paperclip', 16) + '添加凭证', () => addEvidence(b, c)) : ''}</div>${attachments(b)}
 <h3>办理时间线</h3>${listHistory(b.events)}`,
  )
}
