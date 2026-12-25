import { esc, icon, kv, tag } from '../../components/operations/ui.js'
import { ghost, listHistory } from '../shared/record-controls.js'
import { attachments, quantities } from '../traceability/batch-evidence.js'
import { reviewActions } from './alert-actions.js'
import { evidenceSummary, reviewHistory } from './alert-evidence.js'
import './alert-detail.css'

export function alertDetail(r, c) {
  const b = c.data.batches.find((b) => b.id === r.batch)
  const history = r.events || []
  const actions = reviewActions(r, c)
  const fields = [
    ['关联单位', r.company],
    ['辖区', r.zone],
    ['核查人', r.owner || '未登记'],
    ['最近更新', history.at(-1)?.time || r.date],
  ]
  if (r.source) {
    const source = [c.data.sites, c.data.devices, c.data.dossiers, c.data.vehicles]
      .map((records) => records.find((item) => item.id === r.source))
      .find(Boolean)
    fields.push(['来源编号', r.source])
    if (source) fields.push(['关联来源', source.name || source.plate])
  }
  if (r.batch) fields.push(['关联批次', r.batch])
  c.modal(
    '工单核查　' + r.id,
    `<div class="sv-detail">
      <div class="sv-trigger" data-risk="${esc(r.level)}">
        <div class="bar"><h3>${icon('ShieldAlert')}${esc(r.type)}</h3><div class="flex">${tag(r.level)}${tag(r.status)}</div></div>
        <p>${esc(r.reason)}</p>
        <p>AI提示，仅供复核。${r.referralPending ? '已登记模拟移送，须核对反馈，当前工单仍未办结。' : ''}</p>
      </div>
      ${kv(fields)}
      ${evidenceSummary(r.evidencePack)}
      ${(r.evidenceHistory || []).map((pack, i) => evidenceSummary(pack, '历史证据包 ' + (i + 1))).join('')}
      ${
        b
          ? `<h3>批次计量</h3>${quantities(b)}
         <div class="bar">处置回执　${esc(b.receipt || '尚未登记')}${ghost('查看原始记录', () => c.detail(b.id))}</div>${attachments(b)}`
          : ''
      }
      ${reviewHistory(r)}
      <h3>办理记录 <small>${history.length} 条</small></h3>
      ${history.length ? listHistory(history) : '<p>暂无办理记录</p>'}
      ${actions ? `<div class="flex end">${actions}</div>` : ''}
    </div>`,
  )
}
