import { attributes, types } from '../../workspace/regulation.js'
import { field, driverNames, reviewer } from '../record-controls.js'
import { availableParents, isProfile, waterTypes } from './records.js'
import { contractLines, options, profileLines, qualityLines } from './lines.js'

const text = (key, label, value = '', extra = {}) => field(key, label, 'text', value, extra)
const choose = (key, label, options, value = '', extra = {}) => field(key, label, 'select', value, { options, ...extra })
const number = (key, label, min = 0) => field(key, label, 'number', '', { min, step: 0.001 })
const tonnes = (key, label, min) => number(key, label + '（吨）', min)
const note = (required = false, label = required ? '办理原因' : '补充说明') =>
  field('note', label, 'textarea', '', { required })
const slots = ['上午', '下午', '全天']
const historical = (label) => choose('historical', '录入方式', ['新增', '补录' + label], '新增')
const period = (c) => field('period', '统计月份', 'month', c.today.slice(0, 7), { max: c.today.slice(0, 7) })
const date = (key, label, day, extra) => field(key, label, 'date', day, extra)
export const categories = {
  filing: ['基本信息', 'Building2', '保存企业资料后，按环保手续上传必需附件，再提交至属地分局。'],
  change: ['信息变更', 'FileCheck2', '从当前已批档案发起变更。审核前原档案继续生效，历史合同与联单保留原版本。'],
  agreement: ['转移合同', 'Link', '按批复类别填写签订明细。合同由处理中心确认，提前注销也需对方确认。'],
  annual: ['申报计划', 'CalendarDays', '选择有效合同，填写本年度转移量，提交属地分局审核。补录时须上传已审核申报表。'],
  monthly: ['储水能耗', 'Gauge', '每家企业按月填报一次。用水与用电单独记录，均为手填数据。'],
  pickup: ['拉水申请', 'Truck', '保存草稿后发起核查。定性与资质通过后，再提交给合同指定的处理中心。'],
  manifest: ['联单查询', 'FileCheck2', '受理后可查询转移记录，按联单号核对实际收水、中心接收及处理回执。'],
  outlet: ['处理排放', 'Recycle', '按月登记处理去向。请使用实际记录，未计量项不可按零代填。'],
  quality: ['污染物检测报告', 'ScanLine', '每年提交一份报告，可录入多个指标。上传带 CMA 章的原件后提交属地分局备案。'],
}

function details(c, kind, targets) {
  const year = text('year', '申报年度', c.today.slice(0, 4), { pattern: '[1-9][0-9]{3}', maxlength: 4 })
  const suggested = (key, label, common = []) => {
    const choices = [...common, ...c.data.dossiers.filter((p) => p.kind === kind).map((p) => p[key])].filter(Boolean)
    return choices.length ? choose(key, label, choices, '', { allowOther: true }) : text(key, label)
  }
  switch (kind) {
    case 'filing':
    case 'change':
      return [
        text('companyId', '企业编号', '', { displayOnly: true }),
        text('creditCode', '统一社会信用代码'),
        text('legalPerson', '法定代表人'),
        text('street', '所属镇街'),
        text('contact', '联系人'),
        field('phone', '联系电话', 'tel'),
        text('address', '企业地址', '', { full: true }),
        text('industry', '行业类别（选填）', '', { required: false, placeholder: '多个行业用顿号分隔' }),
        text('process', '产水工艺'),
        text('permit', '环评批复编号', '', { required: false }),
        text('acceptance', '验收文号', '', { required: false }),
        text('permitNo', '排污证编号', '', { required: false }),
        date('permitExpiry', '排污证到期时间', '', { required: false }),
      ]
    case 'agreement':
      return [
        historical('已生效合同'),
        choose('destination', '处理中心', targets, targets.length === 1 ? targets[0] : ''),
        text('reference', '合同编号'),
        text('contractType', '签订类型', '年度合同'),
        date('signedDay', '签订日期', c.today),
        date('start', '协议开始日期', c.today),
        date('expiry', '合同有效期至', anniversary(c.today)),
        field('explanation', '超量说明', 'textarea', '', { required: false }),
      ]
    case 'annual':
      return [
        historical('已审核申报表'),
        year,
        choose('waterType', '合同废水类别', []),
        text('pollutants', '主要污染物'),
        { ...tonnes('limit', '批复年水量', 0.001), required: false, displayOnly: true, placeholder: '无明确年量' },
        tonnes('amount', '计划转移量', 0.001),
        { ...tonnes('monthAmount', '月申报量（选填）'), required: false },
      ]
    case 'monthly':
      return [
        period(c), tonnes('opening', '期初储量'), tonnes('generated', '本期产生'),
        tonnes('closing', '期末储量'), number('water', '用水量（m³）'), number('power', '用电量（kWh）'),
      ]
    case 'pickup':
      return [
        choose('waterType', '废水类别', []),
        choose('objectClass', '监管对象分类', [types[0], types[2]], types[0]),
        choose('certainty', '属性情况', attributes, attributes[0]),
        text('declarationBasis', '转移依据或待核查原因'),
        date('day', '预约日期', c.today),
        choose('slot', '上门时段', slots),
        tonnes('amount', '预约水量', 0.001),
        text('precautions', '特性与注意事项'),
      ]
    case 'outlet':
      return [
        period(c), text('permit', '排放许可或登记依据'),
        suggested('method', '处理方式', ['物化处理', '生化处理', '物化与生化组合处理', '膜处理']),
        suggested('outfall', '排口及去向'),
        tonnes('opening', '期初库存'), tonnes('closing', '期末库存'), tonnes('treated', '处理量'),
        tonnes('discharged', '排放量'), tonnes('reuse', '回用量'), tonnes('loss', '其他去向及损耗'),
      ]
    case 'quality':
      return [
        { ...year, label: '报告年度' }, text('reference', '报告编号'),
        date('day', '检测日期', c.today, { max: c.today }), text('lab', '检测单位'),
        choose('cma', '报告原件是否带有 CMA 章', ['是', '否']),
      ]
  }
}

function anniversary(start) {
  if (!start) return ''
  const day = new Date(start)
  day.setUTCFullYear(day.getUTCFullYear() + 1)
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

function contractDates(editor) {
  const { historical, start, expiry, signedDay } = editor.elements
  const hint = document.createElement('small')
  historical.after(hint)
  function update() {
    const old = historical.value.startsWith('补录')
    signedDay.max = old ? '2021-05-31' : ''
    signedDay.min = old ? '' : '2021-06-01'
    hint.textContent = old ? '补录适用于 2021 年 6 月 1 日前签订的合同。' : '默认一年，可调整有效期。'
    start.min = signedDay.value
    expiry.min = start.value
  }
  historical.onchange = update
  signedDay.onchange = () => {
    start.value = signedDay.value
    start.onchange()
  }
  start.onchange = () => {
    expiry.value = anniversary(start.value)
    update()
  }
  update()
}

function bindParent(editor, c, kind, parents, row) {
  const { parent, limit, waterType, day } = editor.elements
  const hint = document.createElement('small')
  parent.after(hint)
  const update = () => {
    const p = parents.find((r) => r.id === parent.value)
    const agreement = kind === 'annual' ? p : c.data.dossiers.find((r) => r.id === p?.parent)
    const source = kind === 'annual' && p?.items?.length ? p.items : waterTypes(p)
    const choices = source.map((item) => item.waterType)
    waterType.innerHTML = options(choices)
    if (choices.includes(row.waterType)) waterType.value = row.waterType
    hint.textContent = p ? [p.destination, agreement?.start, agreement?.expiry && '有效至 ' + agreement.expiry].filter(Boolean).join(' · ') : ''
    if (kind === 'annual') {
      const profile = c.data.dossiers.find((r) => r.id === p?.parent)
      const fill = () => {
        const type = waterTypes(profile).find((line) => line.waterType === waterType.value)
        const item = source.find((line) => line.waterType === waterType.value)
        limit.value = item?.limit ?? type?.limit ?? p?.limit ?? ''
        limit.readOnly = !!limit.value
      }
      waterType.onchange = fill
      fill()
      if (row.limit != null && row.parent === p?.id && !limit.value) limit.value = row.limit
    } else if (p && agreement) {
      day.min = [p.year + '-01-01', agreement.start || ''].sort().at(-1)
      day.max = [p.year + '-12-31', agreement.expiry].sort()[0]
      if (day.value < day.min || day.value > day.max) day.value = day.min
    }
  }
  parent.onchange = update
  update()
}

export const immediate = (kind) => ['monthly', 'outlet'].includes(kind)

export function editSheet(c, kind, row = {}) {
  const units = (type) => c.data.companies.filter((o) => o.status === '正常' && o.type === type)
  const targets = units('处置单位').map((o) => o.name)
  const producers = units('产废企业')
  const parents = availableParents(c, kind).filter((p) => !row.company || p.company === row.company)
  const linked = ['annual', 'pickup', 'change'].includes(kind)
  const choices = parents.map((p) => ({
    value: p.id,
    label: [p.id, p.company, p.destination, p.year || p.expiry, p.waterType].filter(Boolean).join(' · '),
  }))
  const orgs = kind === 'outlet' ? [...targets, ...producers.map((u) => u.name)]
    : kind === 'agreement' ? parents.map((p) => p.company) : producers.map((u) => u.name)
  const company = row.company || c.actorCompany || (orgs.length === 1 ? orgs[0] : '')
  const parent = row.parent || (choices.length === 1 ? choices[0].value : '')
  const org = linked
    ? choose('parent', { annual: '关联合同', pickup: '关联年度计划', change: '原档案编号' }[kind], choices, parent)
    : choose('company', kind === 'outlet' ? '排放单位' : '产废企业', row.company ? [row.company] : orgs, company)
  const fields = [{ ...org, full: true }, ...details(c, kind, targets), note(kind === 'change', kind === 'change' ? '变更原因' : '补充说明')]
  const original = kind === 'change' ? parents.find((p) => p.id === parent) : null
  const source = original && !row.id ? { ...original, parent, note: '' } : row
  const preset = fields.map((f) => {
    let value = source[f.key] ?? f.value
    if (f.key === 'historical') value = f.options[Number(!!source.historical)]
    if (f.key === 'cma') value = source.cma == null ? '' : source.cma ? '是' : '否'
    return { ...f, value }
  })
  let read = () => ({})
  const editor = c.form(
    (row.id ? '修改' : '新增') + categories[kind][0],
    preset,
    (values) => {
      const prior = linked && parents.find((p) => p.id === values.parent)
      const fields = { ...values, ...read(), kind, company: prior ? prior.company : values.company }
      if ('historical' in values) fields.historical = values.historical.startsWith('补录')
      if ('cma' in values) fields.cma = values.cma === '是'
      return c.act('save', 'dossiers', row.id || '', fields)
    },
    immediate(kind) ? '确认登记' : '保存草稿',
  )
  editor.classList.add('ww-editor')
  if (!immediate(kind)) {
    // Stars indicate the information required for submission, not for a temporary save.
    for (const ctrl of editor.querySelectorAll('[required]')) {
      if (!['company', 'parent'].includes(ctrl.name)) ctrl.required = false
    }
    editor.querySelector('.formFields').insertAdjacentHTML('beforebegin',
      '<p class="ww-help">带星号的项目请在提交前补齐。草稿仅本企业可编辑，保存后可上传附件。</p>')
  }
  if (isProfile(kind)) {
    const fill = () => {
      const org = producers.find((u) => u.name === (editor.elements.company?.value || original?.company))
      editor.elements.companyId.value = org?.id || ''
      for (const key of ['creditCode', 'address', 'contact']) {
        editor.elements[key].value = source[key] || org?.[key] || ''
      }
      editor.elements.creditCode.readOnly = !!org?.creditCode
    }
    fill()
    if (kind === 'change') {
      editor.elements.parent.onchange = () => editSheet(c, kind, { parent: editor.elements.parent.value })
    } else editor.elements.company.onchange = fill
    read = profileLines(editor, c.data, source)
  } else if (kind === 'agreement') {
    contractDates(editor)
    read = contractLines(editor, row, () => parents.find((p) => p.company === editor.elements.company.value))
  } else if (kind === 'quality') read = qualityLines(editor, row)
  else if (linked) bindParent(editor, c, kind, parents, row)
}

export function processSheet(c, r, action, title) {
  const assignment = action === 'approve' && r.kind === 'pickup'
  const vehicles = c.data.vehicles.filter((v) => v.status === '在线')
  const fields = []
  if (['approve', 'reject', 'retain', 'closeContract'].includes(action)) fields.push(reviewer(c))
  if (assignment) {
    const carriers = c.data.dossiers.map((p) => p.carrier).filter(Boolean)
    const dispatcher = c.role === '调度员'
    fields.push(
      dispatcher ? choose('carrier', '承运单位', [r.destination], r.destination)
        : carriers.length ? choose('carrier', '承运单位', carriers, '', { allowOther: true }) : text('carrier', '承运单位'),
      choose('plate', '车牌', vehicles.map((v) => v.plate), '', { allowOther: !dispatcher }),
      choose('driver', '驾驶员', driverNames(c.data), '', { allowOther: !dispatcher }),
      text('licence', '道路运输证号'),
    )
  }
  if (action === 'reply') fields.push(
    date('workDay', '作业日期', r.workDay || r.day, { min: r.day }),
    choose('workSlot', '作业时段', slots, r.workSlot || r.slot),
  )
  if (['acceptPickup', 'arrivePickup'].includes(action)) fields.push(
    text('company', '上门企业', r.company, { displayOnly: true }),
    text('plate', '车牌及驾驶员', r.plate + ' · ' + r.driver, { displayOnly: true }),
    text('workDay', '作业时间', (r.workDay || r.day) + ' · ' + (r.workSlot || r.slot), { displayOnly: true }),
    text('waterType', '预约废水及水量', r.waterType + ' · ' + r.amount + ' 吨', { displayOnly: true }),
  )
  const confirmed = action === 'collect' && r.pickupFlowVersion === 2
  if (confirmed) {
    fields.push(
      text('verifiedType', '现场核验废水类别', r.verifiedType, { displayOnly: true }),
      text('verifiedAmount', '现场核验水量（吨）', r.verifiedAmount, { displayOnly: true }),
      text('verifiedDay', '现场计量日期', r.verifiedDay, { displayOnly: true }),
      text('verifiedSource', '计量依据及凭证号', r.verifiedSource, { displayOnly: true }),
    )
  } else if (['verifyPickup', 'collect', 'receive'].includes(action)) {
    const collect = action !== 'receive'
    const expected = collect ? r.amount : r.collected
    const types = [...new Set([r.waterType, ...(r.items || []).map(item => item.waterType)].filter(Boolean))]
    fields.push(
      text('expectedType', collect ? '预约废水类别' : '收运废水类别', r.collectType || r.waterType, { displayOnly: true }),
      text('expectedAmount', collect ? '预约水量（吨）' : '收运水量（吨）', expected, { displayOnly: true }),
      choose('actualType', collect ? '现场核实废水类别' : '接收核实废水类别', types, '', { allowOther: true }),
      date('actualDay', '实际日期', c.today, { min: collect ? r.workDay || r.day : r.collectDay, max: c.today }),
      tonnes('actual', collect ? '实际收运量' : '实际接收量', 0.001),
      text('sourceLabel', '计量依据及凭证号'),
    )
  }
  if (action === 'approve' && r.kind === 'quality') fields.push(
    choose('cmaChecked', '核对检测报告原件', ['已核对 CMA 章']),
  )
  if (action === 'reject') fields.push(text('returnItems', '需补正的项目', '', {
    required: false, full: true, placeholder: '可列出多个字段或缺失材料',
  }))
  const tips = {
    acceptPickup: '请核对派车信息和注意事项。' + (r.precautions || ''),
    arrivePickup: r.pickupFlowVersion === 2 ? '到达企业后确认，随后核验类别与水量。' : '到达上门企业后确认，随后上传现场影像。',
    verifyPickup: '按现场实测填写，核验后水量锁定。类别不符时请暂停收水，联系处理中心核查。',
    collect: confirmed ? '核对现场记录与影像。确认后按以上实测值进入转移中。'
      : '核实废水类别并按现场计量填写。类别不符时请暂停收水，联系处理中心核查。',
    receive: '核对废水类别，按实际接收量登记。与收运量不符时会生成量差核查工单。',
    requestCheck: '仅提交属地核查，核验通过后需另行提交处理中心。',
    submit: '本次提交给' + (['agreement', 'pickup'].includes(r.kind) ? r.destination : '属地分局') + '。',
    remind: '提醒本单当前承办人，不会重复创建申请。',
    withdraw: '撤回后关闭本次待办，原编号保留，可编辑后重提。',
    delete: '删除尚未提交的草稿及关联附件，删除后无法恢复。',
  }
  fields.push({ ...note(assignment || ['reject', 'cancel'].includes(action)), hint: tips[action] })
  const editor = c.form(title + ' · ' + r.id, fields, (v) => {
    if (v.cmaChecked) v.cmaChecked = true
    return c.act(action, 'dossiers', r.id, v)
  }, title)
  if (assignment) {
    const { plate, driver, licence } = editor.elements
    plate.addEventListener('change', () => {
      const vehicle = vehicles.find((v) => v.plate === plate.value)
      if (!vehicle) return
      if (c.role === '调度员') driver.replaceChildren(new Option(vehicle.driver, vehicle.driver))
      if ([...driver.options].some((o) => o.value === vehicle.driver)) {
        driver.value = vehicle.driver
        driver.dispatchEvent(new Event('change'))
      }
      licence.value = vehicle.licence || ''
    })
  }
}
