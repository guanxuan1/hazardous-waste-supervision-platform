import { btn, esc, form, kpis, kv, modal, table, tag } from '../../components/operations/ui.js'
import { field, reviewer } from '../shared/record-controls.js'
import { card, deck, feature, priority } from '../shared/record-cards.js'
import { models } from './resources.js'

const labels = {
  trainingData: '注明样本范围及来源。规则模型可说明无需训练。',
  validationData: '填写验证样本、周期或数据缺口。',
  performance: '注明指标、单位及结果。未验证时说明原因。',
  exitCriteria: '说明触发暂停或退役的条件。',
}

function register(c, previous = {}) {
  const inputs = models.fields.map(({ key, label }) => {
    const short = ['name', 'type', 'version'].includes(key)
    const value = previous.id && key === 'version' ? '' : previous[key]
    return field(key, label, 'text', value ?? (key === 'purpose' ? previous.note : '') ?? '', {
      full: !short,
      maxlength: short ? 80 : 1000,
      hint: previous.id && key === 'version' ? '原版本 ' + previous.version + '，请填写新版本。' : labels[key],
    })
  })
  form(previous.id ? '修订模型卡 · ' + previous.id : '登记模型卡', inputs, (values) =>
    c.act('registerModel', 'models', previous.id || '', {...values,scope:'D-1'}), '提交复核')
}

function review(c, row) {
  form('复核模型卡 · ' + row.name + ' · ' + row.version, [
    reviewer(c, '复核人'),
    field('conclusion', '复核结论', 'select', '', { options: ['通过', '退回'] }),
    field('reviewBasis', '复核依据', 'textarea', '', {
      hint: '写明验证记录、适用边界与复核理由。复核通过仅确认本版登记资料。',
    }),
  ], (values) => c.act('reviewModel', 'models', row.id, values), '确认复核')
}

function retire(c, row) {
  form('退役模型卡 · ' + row.name + ' · ' + row.version, [
    field('note', '退役依据', 'textarea', '', { hint: '退出条件为 ' + row.exitCriteria + '。不影响运行程序。' }),
  ], (values) => c.act('retireModel', 'models', row.id, values), '登记退役')
}

export function details(c, row) {
  const pending = row.status === '待复核'
  const actions = []
  if (pending && c.can('复核员') && c.current?.account !== row.submittedBy)
    actions.push(btn('复核模型卡', () => review(c, row), 'primary'))
  if (!pending && c.can('运维员')) {
    actions.push(btn('登记新版本', () => register(c, row), 'primary'))
    if (row.status === '已复核') actions.push(btn('登记退役', () => retire(c, row), 'ghost'))
  }
  const trail = row.submittedAt ? [
    ['前版编号', row.previousId], ['提交人', row.submittedBy], ['提交时间', row.submittedAt],
    ['复核人', row.reviewer], ['复核时间', row.reviewedAt], ['复核结论', row.conclusion],
    ['复核依据', row.reviewBasis],
    ...(row.retiredAt ? [['退役人', row.retiredBy], ['退役时间', row.retiredAt], ['退役依据', row.retirementBasis]] : []),
  ] : []
  modal('模型卡 · ' + row.id, '<div class="model-sheet"><div class="bar"><h3>' + esc(row.name) +
    '</h3>' + tag(row.status) + '</div>' +
    kv(models.fields.map(({ key, label }) => [label, row[key] ?? (key === 'purpose' ? row.note : null)])) +
    (trail.length ? '<h3>登记与复核</h3>' + kv(trail) : '<p>当前范围未提供复核资料，缺项以横线标记。</p>') +
    '<div class="flex end">' + actions.join('') + '</div></div>')
}

export function registrationTable(c) {
  const rows = priority(c.data.models, c.pageId)
  const statuses = ['待复核', '已复核', '已退役']
  const metrics = kpis([
    ['登记总数', rows.length, '版', 'Layers'],
    ...statuses.map((s) => [s, rows.filter((r) => r.status === s).length, '版', 'ClipboardCheck']),
  ], [{}, ...statuses.map((status) => ({ filter: { status } }))])
  const inspect = (row) => btn('查看模型卡', () => details(c, row), 'ghost compact')
  const visual = deck(c, '模型卡', 'Layers', (r) => card(c, r, {
    title: r.name,
    sub: r.type,
    tone: r.status === '已复核' ? 'teal' : r.status === '待复核' ? 'amber' : 'blue',
    body: feature('Layers', '登记版本', r.version, r.purpose || r.note || '仅登记'),
    foot: esc(r.reviewer ? '复核人 ' + r.reviewer : r.date),
    actions: inspect(r),
  }))
  return metrics + table({
    title: '模型注册表',
    rows,
    visual,
    search: '查模型名称、编号或版本',
    filters: [['status', '全部登记状态'], ['type', '全部模型类型']],
    actions: c.can('运维员') ? btn('登记模型卡', () => register(c), 'primary') : '',
    columns: [
      ['编号', 'id'], ['名称', 'name'], ['类型', 'type'], ['版本', 'version'],
      ['登记状态', (row) => tag(row.status)], ['复核人', 'reviewer'], ['复核时间', 'reviewedAt'],
      ['操作', inspect],
    ],
  })
}

export function registerRuntime(c, model) {
  if (!model.version) return ''
  const row = c.data.models.find((r) => r.name === model.name && r.version === model.version)
  if (row) return btn('查看登记 · ' + esc(row.status), () => details(c, row), 'ghost compact')
  return c.can('运维员') ? btn('登记本版资料', () => register(c, model), 'ghost compact') : ''
}
