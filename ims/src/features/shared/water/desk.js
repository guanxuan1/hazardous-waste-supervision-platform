import { btn, esc, fmt, icon, kv, link, table, tag, saveBlob } from '../../../components/operations/ui.js'
import { attachments, addEvidence } from '../../traceability/batch-evidence.js'
import { card, deck, facts, feature, priority } from '../record-cards.js'
import { info, workArea } from '../../logistics/components/shared.js'
import { categories, editSheet, processSheet } from './forms.js'
import '../extensions.css'

const fields = {
  id: '记录编号',
  name: '单据',
  status: '办理状态',
  company: '单位',
  zone: '辖区',
  date: '业务日期',
  street: '所属镇街',
  industry: '行业',
  process: '产水工艺',
  permit: '批复文号',
  waterType: '废水类别',
  destination: '处理中心',
  reference: '外部编号',
  expiry: '合同有效期',
  parent: '关联单据',
  year: '年度',
  pollutants: '主要污染物',
  limit: '批复年水量（吨）',
  amount: '计划或预约量（吨）',
  period: '月份',
  opening: '期初（吨）',
  generated: '产生（吨）',
  closing: '期末（吨）',
  water: '用水（m³）',
  power: '用电（kWh）',
  day: '业务发生日',
  slot: '时段',
  precautions: '特性与注意事项',
  carrier: '承运单位',
  licence: '运输证号',
  plate: '车牌',
  driver: '驾驶员',
  collected: '已收运（吨）',
  received: '已接收（吨）',
  collectDay: '收运日',
  receiveDay: '接收日',
  collectBy: '收运账号',
  receiveBy: '接收账号',
  collectSource: '收运依据',
  receiveSource: '接收依据',
  method: '处理方式',
  outfall: '排口及去向',
  treated: '处理（吨）',
  discharged: '排放（吨）',
  reuse: '回用（吨）',
  loss: '其他及损耗（吨）',
  lab: '检测单位',
  indicator: '检测指标',
  reading: '检测值',
  unit: '计量单位',
  note: '说明',
}

function caption(k, kind) {
  if (k === 'limit' && kind === 'quality') return '对照值'
  if (k === 'day') return kind === 'pickup' ? '预约日' : '检测日'
  return fields[k]
}
export { detail as waterDetail }
function detail(c, r) {
  const pairs = Object.keys(fields)
    .filter((k) => r[k] != null && r[k] !== '')
    .map((k) => [caption(k, r.kind), r[k]])
  const parent = c.data.dossiers.find((p) => p.id === r.parent)
  const record = r.events.map((e) => [e.action, e.time + ' · ' + e.role + ' · ' + e.account + ' ' + e.note])
  const download = () =>
    saveBlob(
      r.name + '-' + r.id + '.txt',
      '\ufeff本地演示 · ' + r.id + '\n' + [...pairs, ...record].map((pair) => pair.join('　')).join('\n'),
    )
  c.modal(
    r.name + ' · ' + r.id,
    kv(pairs) +
      `<div class="flex">${btn('下载单据', download)}
   ${parent ? btn('查看上游单据', () => detail(c, parent)) : ''}
   ${c.can('处置员', r.kind === 'outlet' ? '处置员' : '企业经办人') ? btn('添加佐证', () => addEvidence(r, c, 'dossiers')) : ''}</div>
   ${attachments(r)}<h3>办理记录</h3>${kv(record)}`,
  )
}
function actions(c, r) {
  const items = [btn('详情', () => detail(c, r), 'compact')]
  const act = (key, title) => items.push(btn(title, () => processSheet(c, r, key, title), 'compact primary'))
  if (c.can('企业经办人')) {
    if (['草稿', '退回修改'].includes(r.status))
      items.push(btn('编辑', () => editSheet(c, r.kind, r), 'compact'))
    if (r.status === '草稿') act('submit', '提交')
    if (r.status === '合同有效') act('cancel', '申请注销')
  }
  if ((r.status === '审核中' && c.can('审批员')) || (r.status === '处理中心确认' && c.can('处置员'))) {
    act('reject', '退回')
    act('approve', r.kind === 'pickup' ? '受理派车' : '确认通过')
  }
  if (r.status === '注销待确认' && c.can('处置员')) {
    act('retain', '保留合同')
    act('closeContract', '确认注销')
  }
  if (r.status === '待转移' && c.can('驾驶员')) act('collect', '确认收水')
  if (r.status === '转移中' && c.can('处置员')) act('receive', '确认接收')
  return `<div class="flex">${items.join('')}</div>`
}
function body(r) {
  const tons = (n) => (n == null ? '待确认' : fmt(n) + ' 吨')
  switch (r.kind) {
    case 'filing':
      return (
        feature('Building2', r.industry, r.waterType, r.process) +
        facts([
          ['镇街', r.street],
          ['批复年水量', tons(r.limit)],
        ])
      )
    case 'agreement':
      return feature('Link', r.reference, r.waterType, '有效期至 ' + r.expiry)
    case 'annual':
      return (
        feature(
          'CalendarDays',
          r.year + ' 年计划',
          tons(r.amount),
          r.amount > r.limit ? '超过填报的批复年水量' : '批复年水量 ' + tons(r.limit),
        ) +
        facts([
          ['关联合同', r.parent],
          ['主要污染物', r.pollutants],
        ])
      )
    case 'monthly':
      return (
        feature('Gauge', r.period + ' 期末储量', tons(r.closing), '本期产生 ' + tons(r.generated)) +
        facts([
          ['用水量', fmt(r.water) + ' m³'],
          ['用电量', fmt(r.power) + ' kWh'],
        ])
      )
    case 'pickup':
      return (
        feature('Truck', r.day + ' ' + r.slot, tons(r.amount), r.plate || '预约收水') +
        facts([
          ['实际收运', tons(r.collected)],
          ['中心接收', tons(r.received)],
        ])
      )
    case 'outlet':
      return (
        feature('Recycle', r.period + ' 处理量', tons(r.treated), r.outfall) +
        facts([
          ['排放量', tons(r.discharged)],
          ['回用量', tons(r.reuse)],
        ])
      )
    case 'quality':
      return (
        feature(
          'ScanLine',
          r.indicator,
          r.reading + ' ' + r.unit,
          (r.reading > r.limit ? '超过' : '未超过') + '填报对照值 ' + r.limit + ' ' + r.unit,
        ) +
        facts([
          ['报告编号', r.reference],
          ['检测单位', r.lab],
        ])
      )
  }
}

export function waterDesk(c, kinds) {
  const records = c.data.dossiers
  const selected = records.find((r) => r.id === c.pageId)
  const kind = kinds.find((k) => k === c.pageId || k === selected?.kind) ?? kinds[0]
  const [name, glyph, tip] = categories[kind]
  const rows = priority(
    records.filter((r) => r.kind === kind),
    c.pageId,
  )
  const head = `<nav class="ext-tabs" aria-label="废水业务">${kinds.map((k) => `<a href="#${c.page}/${k}" aria-current="${k === kind ? 'page' : 'false'}">${icon(categories[k][1])}${categories[k][0]}<b>${records.filter((r) => r.kind === k).length}</b></a>`).join('')}</nav>`
  const parentKind = kind === 'annual' ? 'agreement' : kind === 'pickup' ? 'annual' : ''
  const validAgreement = (a) => a.kind === 'agreement' && a.status === '合同有效' && a.expiry >= c.today
  const ready =
    !parentKind ||
    records.some((r) =>
      parentKind === 'agreement'
        ? validAgreement(r)
        : r.kind === 'annual' &&
          r.status === '通过审核' &&
          records.some((a) => a.id === r.parent && validAgreement(a)),
    )
  const tools = c.can(kind === 'outlet' ? '处置员' : '企业经办人')
    ? ready
      ? btn(icon('Plus', 16) + '新增' + name, () => editSheet(c, kind), 'primary')
      : link(parentKind === 'annual' ? '先办理年度计划' : '先办理转移合同', 'water/' + parentKind, 'primary')
    : ''
  const related = parentKind && ready ? link('查看' + categories[parentKind][0], 'water/' + parentKind) : ''
  const keys = Object.keys(fields).filter(
    (k) => k !== 'name' && k !== 'status' && rows.some((r) => r[k] != null),
  )
  const stage = `<div class="bar ext-tip">${info(tip)}<div class="flex">${related}${link('水平衡', 'balance')}${c.page === 'water' ? link('处理中心', 'outfall') : link('企业申报', 'water')}</div></div>`
  if (!rows.length) {
    const steps = {
      filing: ['选择企业与申报工艺', '保存并提交报备', '审批员核实'],
      agreement: ['企业登记合同', '处理中心确认', '关联年度计划'],
      annual: ['选择有效合同', '填写转移量及污染物', '审批员审核'],
      monthly: ['登记期初与产生量', '填写期末储量及能耗', '核对水平衡'],
      pickup: ['选择已审核计划', '中心受理并派车', '司机确认收水', '中心核对接收'],
      outlet: ['填写处理中心库存', '登记处理去向', '复核排口水量'],
      quality: ['登记检测报告', '填写指标与对照值', '上传佐证并复核'],
    }[kind]
    return workArea(
      head,
      stage,
      `<section class="ext-start"><div class="bar"><h2>${name}</h2>${tools || '<span>切换至对应演示岗位可新增</span>'}</div>
 <div class="ext-steps">${steps.map((step, i) => `<span><b>0${i + 1}</b>${step}</span>`).join('')}</div>
 <small>尚未登记${name}。仅使用虚构演示资料。</small></section>`,
    )
  }
  return workArea(
    head,
    stage,
    table({
      title: name,
      rows,
      search: '搜索单位、编号或月份',
      actions: tools,
      filters: [
        ['status', '全部状态'],
        ['zone', '全部辖区'],
      ],
      visual: deck({ ...c, page: c.page + '-' + kind }, '单据卡', glyph, (r) =>
        card(c, r, {
          title: r.company,
          sub: r.destination || r.zone,
          status: r.status,
          body: body(r),
          tone: r.status === '退回修改' ? 'amber' : r.status === '已登记' ? 'teal' : 'blue',
          actions: actions(c, r),
        }),
      ),
      columns: [
        ...keys.map((k) => [caption(k, kind), k]),
        ['状态', (r) => tag(r.status)],
        ['操作', (r) => actions(c, r)],
      ],
    }),
  )
}
