import { btn, esc, kpis, table, tag } from '../../../components/operations/ui.js'
import { card, deck, facts, feature, priority } from '../../shared/record-cards.js'
import { ruleDetails, threshold } from '../rule-review.js'

export default function RulesPage(c) {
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
  ], [{}, { filter: { status: '启用' } }, { filter: { revision: '办理中' } }])
  const buttons = (r) => btn('版本与依据', () => ruleDetails(c, r), 'compact')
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
    title: '校验规则库', rows, visual, search: '搜索规则、编号或版本',
    filters: [['type', '全部场景'], ['status', '运行状态'], ['revision', '变更进度']],
    columns: [
      ['规则编号', 'id'], ['规则名称', 'name'], ['适用场景', 'type'],
      ['当前阈值', (r) => esc(threshold(r))], ['版本', 'version'], ['有效期至', 'validUntil'],
      ['状态', (r) => tag(r.status)], ['候选版本', (r) => esc(r.pending?.version || '—')],
      ['进度', (r) => tag(r.flowState || '无申请')], ['操作', buttons],
    ],
  })
  return '<div class="stack lg-work">' + metrics + list + '</div>'

}
