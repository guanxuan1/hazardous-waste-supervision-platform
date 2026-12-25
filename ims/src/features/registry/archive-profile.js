// Supplemental fields are optional so historical records can be completed incrementally.
export const pending = '待定性暂存/核查'
export const classes = ['零散工业废水', '液态危险废物', '实验室废液/科研废水', '排入水体废水']
const field = (key, label, extra) => ({ key, label, required: false, ...extra })
const date = (key, label) => field(key, label, { type: 'date' })
const number = (key, label) => field(key, label, { type: 'number', min: 0 })
const select = (key, label, options) => field(key, label, { type: 'select', options })
const qualification = [
  field('qualificationType', '资质类别'),
  field('qualificationScope', '资质适用范围'),
]

export const matrix = [
  field('declarationTemplate', '申报模板'),
  field('transportRule', '运输要求'),
  field('manifestRule', '联单规则'),
  field('disposalRule', '处置单位资质要求'),
  field('retentionRule', '数据留存期限'),
  field('exceptionRule', '异常分级规则'),
]

export const profiles = {
  companies: [
    ['主体识别', [
      field('regionCode', '区域代码'), field('creditCode', '统一社会信用代码'),
      field('industry', '所属行业'), field('businessScope', '主要工艺或业务类型'),
    ]],
    ['环评与许可', [
      field('permit', '环评批复或许可编号'), date('permitExpiry', '许可有效期至'),
      number('annualLimit', '核定年量（吨/年）'), field('permitScope', '核准品类及范围'),
    ]],
  ],
  sites: [
    ['产废与监测', [
      field('processType', '工艺或实验类型'), field('reagentGroup', '主要试剂品类'),
      field('collectionMethod', '收集方式'), field('measurementMethod', '计量方式'),
    ]],
    ['暂存与核查', [
      field('storageType', '设施类型'), field('storageProtection', '防渗与防泄漏措施'),
      date('inspectionDate', '最近检查日'),
      select('inspectionResult', '检查结果', ['正常', '待整改', '待复核']),
    ]],
  ],
  vehicles: [['运输与计量', [
    field('carrier', '承运单位'), field('meterId', '车载计量设备编号'),
  ]]],
  people: [['岗位与资质', [
    ...qualification, field('qualificationNo', '资质证号'), field('duty', '岗位职责'),
  ]]],
  devices: [['计量可信条件', [
    select('sourceType', '证据来源', ['液位', '称重', '流量', 'GPS轨迹', '作业时长', '其他']),
    field('serialNumber', '设备出厂编号'), field('calibrationNo', '校准证书编号'),
    date('calibrationExpiry', '校准有效期至'),
    field('measurementError', '允许误差（含单位）'), field('uncertainty', '测量不确定度（含单位）'),
    number('stableSeconds', '稳定读数窗口（秒）'),
    select('meterReview', '人工核查结果', ['待核查', '通过', '异常']),
  ]]],
  contracts: [['合同范围与处置资质', [
    date('effectiveDate', '合同生效日'), field('coveredCodes', '合同覆盖品类代码', { hint: '多个代码用逗号分隔' }),
    field('qualificationNo', '处置资质编号'), date('qualificationExpiry', '处置资质有效期至'),
    ...qualification,
  ]]],
  wastes: [
    ['监管属性', [
      select('objectClass', '监管属性', [pending, ...classes]),
      field('classBasis', '属性判定依据', { hint: '未完成判定时请保留待核查状态' }),
    ]],
    ['适用规则矩阵', [
      ...matrix, field('ruleVersion', '规则版本'), field('ruleBasis', '规则依据'),
    ]],
  ],
}

export const labFields = [
  field('beforeState', '改造前状况'), field('afterState', '改造后状况'),
  date('acceptanceDate', '验收日期'),
  select('acceptanceResult', '验收结果', ['待验收', '通过', '需整改']),
]

export function profileFields(key) {
  return profiles[key]?.flatMap(([, fields]) => fields) ?? []
}

export function classification(waste) {
  return classes.includes(waste?.objectClass) && waste.classBasis?.trim() ? waste.objectClass : pending
}

export function deviceState(r, today) {
  if (r.status !== '在线') return '设备不可用'
  if (r.meterReview === '异常') return '核查异常'
  if (r.calibrationExpiry && r.calibrationExpiry < today) return '校准已过期'
  if (!r.calibration || r.calibration > today || !r.calibrationExpiry) return '校准待核查'
  if (r.meterReview !== '通过') return '待人工核查'
  return '人工核查通过'
}

// The checklist measures visible fields, separately from expiry and risk signals.
const checks = {
  companies: 'name type regionCode industry businessScope permitExpiry annualLimit permitScope',
  sites: 'name company code processType collectionMethod measurementMethod',
  storage: 'storage capacity code storageType storageProtection inspectionDate inspectionResult',
  vehicles: 'plate driver capacity codes expiry carrier meterId',
  people: 'name company role expiry qualificationType qualificationScope duty',
  devices: 'name company site type sourceType calibration calibrationExpiry meterReview',
  contracts: 'name company destination expiry effectiveDate coveredCodes qualificationExpiry qualificationType qualificationScope',
  wastes: 'name code category package objectClass classBasis ruleVersion ruleBasis ' + matrix.map(f => f.key).join(' '),
  labs: 'experiment pipeline packaging commissioned acceptanceDate acceptanceResult',
}
const labels = {
  name: '名称', type: '类型', company: '所属企业', destination: '处置单位', site: '安装位置',
  code: '品类代码', codes: '可收运代码', capacity: '容量或核载', plate: '车牌号', driver: '驾驶员',
  licence: '道路运输证号', tracker: '定位设备编号', expiry: '有效期', role: '岗位', calibration: '上次校准', category: '类别', package: '包装方式',
  storage: '暂存点', experiment: '实验类型', pipeline: '收集管路', packaging: '包装方式', commissioned: '投用情况',
  ...Object.fromEntries([...Object.keys(profiles).flatMap(profileFields), ...labFields].map(f => [f.key, f.label])),
}
const privateChecks = {
  companies: ['creditCode', 'permit'], people: ['qualificationNo'], devices: ['serialNumber', 'calibrationNo'],
  vehicles: ['licence', 'tracker'], contracts: ['qualificationNo'], labs: ['beforeState', 'afterState'],
}

export function assess({ page, data, today, role }, row) {
  const r = page === 'labs' ? row.project ?? {} : row
  const keys = checks[page].split(' ')
  if (role && role !== '访客') keys.push(...(privateChecks[page] ?? []))
  if (page === 'devices' && ['液位', '称重', '流量'].includes(r.sourceType))
    keys.push('measurementError', 'uncertainty', 'stableSeconds')
  const missing = keys.filter(k => k === 'objectClass' ? classification(r) === pending : !String(r[k] ?? '').trim()).map(k => labels[k])
  const warnings = []
  const deadline = (value, name) => {
    if (value && value < today) warnings.push(name + '已过期')
  }
  let focus
  if (page === 'companies') {
    deadline(r.permitExpiry, '许可')
    const active = data.contracts.some(c => [c.company, c.destination].includes(r.name) &&
      c.status === '生效中' && c.expiry >= today && (!c.effectiveDate || c.effectiveDate <= today))
    focus = active ? '有生效合同' : '未见生效合同'
    if (!active) warnings.push(focus)
  } else if (page === 'wastes' || page === 'sites' || page === 'storage') {
    const waste = page === 'wastes' ? r : data.wastes.find(w => w.code === r.code)
    focus = classification(waste)
    if (focus === pending) warnings.push(pending)
    if (waste?.status === '停用') warnings.push('品类已停用')
    if (page === 'storage' && r.inspectionResult && r.inspectionResult !== '正常') warnings.push(r.inspectionResult)
  } else if (page === 'devices') {
    focus = deviceState(r, today)
    if (focus !== '人工核查通过') warnings.push(focus)
  } else if (page === 'labs') {
    focus = row.project ? r.acceptanceResult || '未登记验收' : '待建档'
    if (focus === '需整改') warnings.push(focus)
  } else {
    deadline(r.expiry, page === 'contracts' ? '合同' : '资质')
    if (page === 'contracts') {
      deadline(r.qualificationExpiry, '处置资质')
      if (r.effectiveDate > today) warnings.push('合同尚未生效')
      if (r.status === '已终止') warnings.push('合同已终止')
    }
    const summary = {
      vehicles: r.carrier || '承运单位待补录',
      people: r.qualificationType || '资质类别待补录',
      contracts: r.qualificationExpiry ? '资质至 ' + r.qualificationExpiry : '处置资质有效期待补录',
    }
    focus = warnings[0] || summary[page]
  }
  return {
    ...row, focus, missing, warnings, checkCount: keys.length,
    coverage: missing.length ? '待补录' : '已齐备',
    review: warnings.length ? '待核查' : '无提示',
  }
}
