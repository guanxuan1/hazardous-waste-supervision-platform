import { http } from '../../api/http/client'
import { btn, esc, fmt, form, kv, tag } from '../../components/operations/ui.js'
import { field } from '../shared/record-controls.js'
import { waterDetail } from '../shared/water/desk.js'
import { batchIndex } from './batch-index.js'
import { fiveSourcePanel, forecastInputs } from './trace-sources.js'
import { confirmManifest, assignReagent } from '../workspace/regulation.js'
import { reviewView } from './trace-review.js'
import './trace-model.css'

const mass = (n) => (n == null ? '待补证' : fmt(n) + ' 吨')

export function findTrace(c) {
  form(
    '反查全过程',
    [field('ref', '输入全链批次号、企业、单据号、计量记录号、附件编号或摘要')],
    async ({ ref }) => {
      await traceModel(c, ref)
      return false
    },
    '查找批次',
  )
}

export async function traceModel(c, ref) {
  const revision = c.viewRevision?.()
  const result = await http.get(
    '/trace',
    (x) =>
      Array.isArray(x?.choices) ||
      (x?.batch?.id && (x.batch.kind === 'pickup' || (x.checks && Array.isArray(x.stages) && x.stages.length > 0))),
    {
      params: { ref },
    },
  )
  // A delayed lookup must not replace a different record or an open editor.
  if (revision !== c.viewRevision?.()) return
  if (c.version !== result.version) throw Error('数据已更新，请刷新工作区')
  if (result.choices) {
    return c.modal(
      '匹配到 ' + result.choices.length + ' 个批次，请选择',
      result.choices
        .map(
          (row) =>
            `<div class="bar hint"><div>${esc([row.company, row.date, row.id, row.status].join(' · '))}
      <small class="bi-card">${esc(row.batchNo)}</small></div>${btn('查看批次', () => {
        c.close()
        c.go('traceability/' + row.batchNo)
      })}</div>`,
        )
        .join(''),
    )
  }
  const { batch: b, stages, checks, issues, weeklyPlan, observations } = result
  if (b.kind === 'pickup') return waterDetail(c, b)
  const saved = b.dispatchDecision
  const decision = saved
    ? kv([
        ['模型版本', saved.result.model],
        ['确认人', saved.account],
        ['方案版本', saved.version],
        ['当时核载利用率', saved.trip.utilizationPct + '%'],
        ['预计全程', saved.trip.mins + ' 分钟'],
        ['确认顺序', saved.trip.order.join(' → ')],
        ...(saved.review?.manual ? [['人工调整', saved.review.reason || '未登记']] : []),
      ])
    : '<small>没有模型派车快照，保留原始办理记录。</small>'
  const evidence = observations
    .map(
      (o) =>
        '<div>' +
        esc(
          [o.kind, o.source, o.recordId, o.at, o.quality, o.tonnes == null ? '' : mass(o.tonnes)]
            .filter(Boolean)
            .join(' · '),
        ) +
        '</div>',
    )
    .join('')
  c.modal(
    '全过程校验 · ' + b.id,
    '<div class="bar"><b>' +
      esc(b.company) +
      '</b>' +
      tag(result.closed ? '已闭环' : '待核对') +
      '</div>' +
      (result.invalidReference ? '<p class="hint warning">查询的回执已作废，以下为当前版本。</p>' : '') +
      batchIndex(c, b, true) +
      '<div class="trace-grid">' +
      stages
        .map(
          (s, i) =>
            '<div class="' +
            (s.done ? 'complete' : '') +
            '"><b>' +
            (i + 1) +
            '　' +
            esc(s.name) +
            '</b><small>' +
            (s.done ? '已记录' : '待补齐') +
            ' · ' +
            esc(s.detail || '暂无记录') +
            '</small></div>',
        )
        .join('') +
      '</div>' +
      '<h3>证据 ' +
      result.complete +
      ' / '+stages.length+'　未办结工单 ' +
      result.openCases +
      '</h3>' +
      kv([
        ['台账单系数估算', mass(checks.theoryT)],
        ['申报减台账估算', mass(checks.declaredMinusTheoryT)],
        ['交接减签收', mass(checks.gapT)],
        ['相对偏差', checks.gapPct == null ? '待补证' : fmt(checks.gapPct) + '%'],
        ['有效多源极差', mass(checks.spreadT)],
        ['账实差额', mass(checks.balanceT)],
      ]) +
      issues
        .map(
          (a) =>
            '<div class="bar hint"><span>' +
            esc(a.id + ' · ' + a.type + ' · ' + a.status) +
            '</span>' +
            btn('查看工单', () => c.alert(a)) +
            '</div>',
        )
        .join('') +
      '<p class="hint">AI提示，仅供复核</p>' +
      reviewView(c, result) +
      forecastInputs(c, result) +
      fiveSourcePanel(c, result) +
      '<h3>预测与调度依据</h3>' +
      (b.objectClass==='实验室废液' && c.can('企业经办人') ? btn('分摊试剂消耗',()=>assignReagent(c,b)):'') +
      (b.receipt && b.manifest && c.can('企业经办人','驾驶员','处置员') ? btn('联单三方确认',()=>confirmManifest(c,b)):'') +
      (weeklyPlan
        ? '<p>当时周预测 ' +
          mass(weeklyPlan.week) +
          ' · 排定 ' +
          esc(weeklyPlan.rhythm || '待核对') +
          ' · ' +
          esc(weeklyPlan.note || weeklyPlan.id) +
          '</p>'
        : '') +
      decision +
      (evidence ? '<details><summary>查看来源记录</summary>' + evidence + '</details>' : '') +
      '<div class="bar"><small>' +
      esc(result.task || '尚未派车') +
      '</small>' +
      btn('查看办理记录', () => c.detail(b.id), 'primary') +
      '</div>',
  )
}
