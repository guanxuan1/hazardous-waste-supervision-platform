import { btn, esc, fmt, icon, kpis, link, table, tag } from '../../components/operations/ui.js'
import { ghost } from '../shared/record-controls.js'
import { traceModel } from './trace-model.js'
import { canCollect, collectButton, isDemo } from './demo-pc.js'
import { declare } from './batch-actions.js'
import { batchCards } from './batch-cards.js'
import { batchNumber, matchesBatch } from './batch-index.js'

// 点位和企业链接缩小表格范围。批次链接保留完整列表，将目标批次排在最前。
export function batchScope(c, compare) {
  const { data: d, pageId } = c
  const focus = d.sites.find((s) => s.id === pageId) || d.companies.find((s) => s.id === pageId)
  const rows = d.batches.filter((b) => {
    if (!focus) return true
    if (focus.storage) return b.company === focus.company && b.site === focus.name
    return b.company === focus.name || b.destination === focus.name
  })
  if (compare) rows.sort(compare)
  if (c.demoPc) {
    const active = b => Number(b.demoBatch && b.billing !== '已确认' && b.status !== '已退回')
    rows.sort((a,b) => active(b)-active(a))
  }
  const selected = (r) => Number(matchesBatch(r, pageId))
  if (pageId && !focus) rows.sort((a, b) => selected(b) - selected(a))
  return { rows, focus }
}

export function batchSummary(rows) {
  const held = rows.filter(r => r.status === '待定性暂存/核查').length
  return kpis(
    [
      ['产废批次', rows.length, '批', 'Package'],
      ['待审批', rows.filter((b) => b.status === '待审批').length, '批', 'ClipboardList', held ? '另有 ' + held + ' 批待定性' : ''],
      ['待关联联单', rows.filter((b) => !b.manifest).length, '批', 'Link'],
      ['已完成处置', rows.filter((b) => b.status === '已处置').length, '批', 'CheckCheck'],
    ],
    [{}, { filter: { status: '待审批' } }, { match: (r) => !r.manifest }, { filter: { status: '已处置' } }],
  )
}

export const manifestColumn = ['联单编号', (r) => esc(r.manifest || '待关联')]

export function trackingLink(batch) {
  if (!batch.plate) return ''
  return batch.status === '已派车'
    ? link('路线预演', 'dispatch/' + batch.id)
    : link('查看轨迹', 'dispatch/' + batch.id)
}

export function batchTable(c, { rows, focus }, { title, reference, actions, detailLabel = '详情' }) {
  const operations = (r) => {
    if (canCollect(c,r)) return collectButton(c,r)
    if (c.role === '运维员' && c.page === 'batches' && !r.evidence?.closed && r.status !== '已退回') {
      if (r.canDispatch && r.status === '待派车' && !r.evidence?.preflight?.length)
        return btn('派车', () => c.next('assign', r.id), 'primary compact')
      if (!isDemo(c,r) || r.evidence?.conflict || r.evidence?.preflight?.length && r.status === '待派车')
        return btn('全过程校验', () => traceModel(c, r.id), 'compact')
      return ''
    }
    const next = actions(r, c)
    return next || (isDemo(c,r) ? '' : ghost(detailLabel, () => c.detail(r.id)))
  }
  const linked = c.page === 'manifests' && c.pageId === 'linked' && !c.metric
  return table({
    title: focus ? focus.name : title,
    rows,
    visual: batchCards(c, operations),
    search: '企业、批次、车牌、联单、回执',
    filters: [
      ['status', '全部状态'],
      ...(c.page === 'manifests'
        ? [
            [
              'linked',
              '全部关联情况',
              {
                initial: linked ? '已关联' : '',
                values: ['已关联', '待关联'],
                match: (r, v) => Boolean(r.manifest) === (v === '已关联'),
              },
            ],
          ]
        : []),
      ['zone', '全部辖区'],
      ['waste', '全部废物'],
    ],
    actions: focus
      ? link('显示全部', c.page)
      : c.can('企业经办人')
        ? btn(icon('Plus', 16) + '新增申报', () => declare(c), 'primary')
        : '',
    columns: [
      ['全链批次号', batchNumber],
      ['申报单号', (r) => ghost(esc(r.id), () => c.detail(r.id)) +
        (r.demoBatch ? '<small class="pc-next">东莞模拟</small>' : '')],
      ['产废企业', 'company'],
      ['产废点', 'site'],
      ['废物名称', 'waste'],
      reference,
      ...(c.page === 'manifests'
        ? [
            ['外部办理状态', 'manifestStatus'],
            ['联单重量 (吨)', (r) => fmt(r.manifestWeight)],
          ]
        : []),
      ['申报量 (吨)', (r) => fmt(r.amount)],
      ['状态', (r) => tag(r.status) + (isDemo(c,r) ? '<small class="pc-next">'+esc(demoNext(r))+'</small>' : '')],
      ['操作', (r) => `<div class="flex">${operations(r)}</div>`],
    ],
  })
}

// One shared hand-off cue across all PC desks, tied to the current manifest revision.
export function demoNext(b) {
  const state = b.status
  if (state === '待定性暂存/核查' || state === '待审批') return '分局审核'
  if (state === '已批准') return '企业预约'
  if (state !== '已退回' && b.evidence?.missing?.includes('试剂消耗')) return '企业核对试剂分摊'
  if (state === '待派车') return b.evidence?.preflight?.[0] || '产业中心派车'
  if (state === '已派车') return b.driverNode === '到达' ? '司机交接' : b.driverNode === '接单' ? '司机到达' : '司机接单'
  if (state === '在途') return '五源 '+(b.evidence?.validSources ?? 0)+'/5 · '+
    (b.evidence?.conflict ? '待复核' : b.driverNode === '离开' ? '待签收' : '待离场')
  if (state === '已签收') return '处置企业登记'
  if (state !== '已处置') return '企业重新申报'
  if (b.billing === '已确认') return '对账已确认'
  if (b.billing === '待企业确认') return '企业确认对账'
  if (b.evidence?.closed) return '处置企业发起对账'
  if (!b.evidence?.proofAt) return '待回传处置凭证'
  if (!['已确认','已办结'].includes(b.manifestStatus)) return '待关联联单'
  const missing = [['驾驶员','司机'],['企业经办人','产废方'],['处置员','处置方']]
    .filter(([party]) => !(b.observations || []).some(o => o.kind === 'confirm' && o.party === party &&
      o.receipt === b.receipt && o.manifest === b.manifest && o.manifestRevision === (b.manifestRevision ?? 0)))
  return missing.length ? '待'+missing.map(item => item[1]).join('、')+'确认' : b.evidence?.missing?.[0] || '待核对'
}
