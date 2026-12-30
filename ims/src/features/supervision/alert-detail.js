import { materialActions } from '../shared/water/materials.js'
import { esc, icon, kv, tag } from '../../components/operations/ui.js'
import { listHistory } from '../shared/record-controls.js'
import { reviewActions } from './alert-actions.js'
import { evidenceSummary, reviewHistory } from './alert-evidence.js'
import './alert-detail.css'

export function alertDetail(r, c) {
  const history = r.events || []
  const actions = reviewActions(r, c)
  const latest = r.statements?.at(-1)
  const lastReview = r.reviews?.at(-1)
  const sourceRecord = c.data.dossiers.find(d=>d.id===r.source)
  const priority = []
  if (r.supplementRole) priority.push(['补证责任方',r.supplementRole],['补证要求',r.supplementRequest])
  if (latest) priority.push(['最新'+latest.kind,[latest.time,latest.note,
      latest.materialNo && latest.materialNo+' · V'+latest.version].filter(Boolean).join(' · ')])
  if (lastReview) priority.push(['上次结论',lastReview.action+' · '+lastReview.conclusion])
  const fields = [
    ['关联单位', r.company],
    ['辖区', c.demoJurisdiction || r.zone],
    ['最近更新', history.at(-1)?.time || r.date],
  ]
  if (r.handling) fields.push(['办理单位',r.handling])
  if (r.tripNo) fields.push(['车次号',r.tripNo])
  if (r.plate) fields.push(['车牌',r.plate])
  if (r.occurredAt) fields.push(['发生时间',r.occurredAt],['发生地点',r.location])
  if (r.centerResult) fields.push(['产业中心处理意见',r.centerResult])
  if (r.owner && r.owner !== r.handling) fields.push(['核查人', r.owner])
  if (r.source) {
    const source = [c.data.sites, c.data.devices, c.data.dossiers, c.data.vehicles]
      .map((records) => records.find((item) => item.id === r.source))
      .find(Boolean)
    fields.push(['来源编号', r.source])
    if (source) fields.push(['关联来源', source.name || source.plate])
  }
  c.modal(
    '工单核查　' + r.id,
    `<div class="sv-detail">
      <div class="sv-trigger" data-risk="${esc(r.level)}">
        <div class="bar"><h3>${icon('ShieldAlert')}${esc(r.type)}</h3><div class="flex">${tag(r.level)}${tag(r.status)}</div></div>
        <p>${esc(r.reason)}</p>
        ${r.referralPending ? '<p>已登记模拟移送，须核对反馈，当前工单仍未办结。</p>' : ''}
      </div>
      ${priority.length?kv(priority):''}
      ${sourceRecord?materialActions(c,sourceRecord):''}
      ${kv(fields)}
      ${evidenceSummary(r.evidencePack)}
      ${(r.evidenceHistory || []).map((pack, i) => evidenceSummary(pack, '历史证据包 ' + (i + 1))).join('')}
      ${reviewHistory(r)}
      <h3>办理记录 <small>${history.length} 条</small></h3>
      ${history.length ? listHistory(history) : '<p>暂无办理记录</p>'}
      ${actions ? `<div class="flex end">${actions}</div>` : ''}
    </div>`,
  )
}
