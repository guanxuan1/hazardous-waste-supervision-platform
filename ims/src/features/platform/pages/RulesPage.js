import { btn, esc, kpis, link, table, tag } from '../../../components/operations/ui.js'
import { canVisit } from '../../../router/audience'
import { card, deck, facts, feature, priority } from '../../shared/record-cards.js'
import { coefficient, limits, propose, controls, ruleDetails, threshold } from '../rule-review.js'

export default function RulesPage(c) {
  const matrix = canVisit(c.current ?? c.role, 'governance/matrix')
    ? link('监管对象分类矩阵与版本发布', 'governance/matrix', 'btn') : ''
  const canReview = c.can('运维员', '审批员', '复核员')
  const rules = c.data.rules.filter((r) => !r.policy && r.type !== '监管对象规则' && (canReview || r.version))
  const rows = priority(rules, c.pageId).map((r) => ({
    ...r,
    state: r.pending ? r.flowState : r.status,
    revision: r.pending ? '办理中' : '无申请',
  }))
  const metrics = kpis([
    ['规则总数', rows.length, '条', 'Layers'],
    ['启用', rows.filter((r) => r.status === '启用').length, '条', 'Activity'],
    ['办理中', rows.filter((r) => r.pending).length, '条', 'ClipboardCheck'],
    ['产废系数', rows.filter((r) => r.type === coefficient).length, '条', 'Scale'],
  ], [{}, { filter: { status: '启用' } }, { filter: { revision: '办理中' } }, { filter: { type: coefficient } }])
  const actions = c.can('运维员')
    ? btn('新增产废系数', () => propose(c, coefficient), 'primary') +
      btn('新增动态阈值', () => propose(c, limits)) + btn('新增登记规则', () => propose(c, '登记规则'))
    : ''
  const buttons = (r) => btn('版本与依据', () => ruleDetails(c, r), 'compact') + controls(c, r)
  const visual = deck(c, '规则卡', 'Scale', (r) => card(c, r, {
    title: r.name,
    sub: r.type,
    status: r.state,
    tone: r.pending ? 'amber' : r.status === '启用' ? 'teal' : 'blue',
    body: feature('Scale', r.version ? '当前阈值' : '候选阈值', threshold(r.version ? r : r.pending || r),
      r.version ? '版本 ' + r.version + ' · ' + r.status : '正式发布后可用') +
      facts([['候选版本', r.pending?.version], ['历史版本', (r.versions || []).filter((v) => v.version !== r.version).length]]),
    foot: r.validUntil ? esc('有效至 ' + r.validUntil) : '',
    actions: buttons(r),
  }))
  const list = table({
    title: '校验规则库', rows, actions, visual, search: '搜索规则、编号或版本',
    filters: [['type', '全部场景'], ['status', '运行状态'], ['revision', '变更进度']],
    columns: [
      ['规则编号', 'id'], ['规则名称', 'name'], ['适用场景', 'type'],
      ['当前阈值', (r) => esc(threshold(r))], ['版本', 'version'], ['有效期至', 'validUntil'],
      ['状态', (r) => tag(r.status)], ['候选版本', (r) => esc(r.pending?.version || '—')],
      ['进度', (r) => tag(r.flowState || '无申请')], ['操作', buttons],
    ],
  })
  return '<div class="stack lg-work">' + metrics + matrix +
    '<div class="hint">运维员提交变更，审批员独立审批，运维员用样例灰度试算，复核员评估后由运维员发布归档。回滚须重新审批。' +
    '办理期间沿用原版本。新增登记规则只留档。液位、计量差额、产废系数和动态偏离阈值接入演示校验。</div>' +
    list + '</div>'
}
