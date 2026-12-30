// The authenticated D-1 snapshot is authoritative. No offline orders enter this list.
function assigned(snapshot) {
  const user = snapshot.current
  if (!user || user.role !== '驾驶员' || !user.name) return []
  return snapshot.data.dossiers.filter(r => r.kind === 'pickup' && r.driver === user.name &&
    (!r.driverCompany || r.driverCompany === user.company))
}

function stationActions(row, add, today) {
  if (row.pickupStage === '待接单') return add('acceptPickup', '确认接单')
  if (row.pickupStage === '已接单') return add('arrivePickup', '确认到达')
  const photo = row.evidence && row.evidence.photo
  if (row.meteringVersion && row.pickupStage === '已到达') {
    if (row.pumpingAt) {
      add('verifyPickup', '登记实测量')
      add('meterReading', '补充计量佐证（选填）')
    } else if (!row.siteCheckedAt || row.siteMismatch || row.preWeighError || row.taskLabel === '核验站点与类别' ||
        (row.preWeigh && row.preWeigh.calibration < today)) add('checkSite', '核验站点与类别')
    else add('startPumping', '开始接水')
    if (!photo) add('upload', '上传现场影像')
  } else if (row.pickupFlowVersion >= 2 && row.pickupStage === '已到达') {
    add('verifyPickup', '登记实测量')
  } else if (!photo) add('upload', '上传现场影像')
  else if (!row.tripNo || row.handoverAt) add('collect', '确认收水')
}

function task(row, today) {
  const actions = []
  const add = (key, label) => actions.push({ key, label })
  const pickup = row.status === '待转移'
  const moving = row.status === '转移中'
  const lead = !row.stopIndex || Number(row.stopIndex) === 1
  let stage = pickup && row.pickupStage ? row.pickupStage : row.status
  let hint = ''
  if (row.routeNotice) {
    stage = '站序已调整'
    hint = row.routeNotice.summary
    add('ackRoute', '查收新站序')
  } else if (row.departurePending) {
    stage = '待离站'
    hint = row.departFrom ? '原站点已调整，请从' + row.departFrom.station + '离站。' : ''
    add('departPickup', row.hasNextStop ? '前往下一站' : '驶往处置中心')
  } else if (row.waitingForStop) {
    stage = '等待前站收运'
  } else if (pickup) {
    if (row.meterReviewPending || row.taskRole === '审批员') {
      hint = '等待环境局' + (row.taskLabel || '核查')
    } else if (row.pickupStage === '已接单' && row.workDay > today) {
      hint = '请于 ' + row.workDay + ' 作业当日确认到达。'
    } else {
      stationActions(row, add, today)
      hint = row.siteMismatch || (row.preWeighError ? '原称重记录无效，请重新核验站点与类别。' : '')
      if (row.pickupStage === '已核验' && row.tripNo && !row.handoverAt) hint = '等待产废企业核对本站实测量。'
    }
    if (row.cancelReasons && row.cancelReasons.length) hint = '取消本次待产业中心核实。' + hint
  } else if (moving) {
    if (row.factoryAt) {
      stage = '已到厂'
      hint = row.transferIssues && row.transferIssues.length ? '等待处置企业复查移交清单。' : '等待处置企业确认整车接收。'
    } else if (row.meteringVersion && row.tripReady && lead) {
      stage = '待到厂打卡'
      add('factoryArrival', '到厂打卡')
    } else hint = row.tripReady === false ? '等待同车其余站点完成收运。' : '等待整车移交。'
  } else if (row.status === '已接收') {
    if (row.billing === '已确认') stage = '已对账'
    else if (row.receipt) stage = '已回执'
    hint = row.taskLabel ? '下一步 · ' + row.taskLabel : ''
  }
  if (row.legacyPickup && (moving || row.status === '已接收') && row.billing !== '已确认' &&
      !(row.evidence && row.evidence.photo)) add('upload', '补传现场影像')
  if ((pickup || moving) && !row.waitingForStop) add('reportTransport', '上报异常')
  return { ...row, stage, hint, actions }
}

function priority(row) {
  if (row.legacyPickup) return 3
  if (row.actions.some(a => a.key !== 'reportTransport')) return 0
  if (row.status === '待转移' || row.status === '转移中') return 1
  return 2
}

function tasks(snapshot) {
  return assigned(snapshot).map(r => task(r, snapshot.today)).sort((a, b) =>
    priority(a) - priority(b) ||
    String(b.tripNo || b.id).localeCompare(String(a.tripNo || a.id)) ||
    (a.stopIndex || 0) - (b.stopIndex || 0) || b.id.localeCompare(a.id))
}

const field = (name, label, value = '', type = 'text', required = true) =>
  ({ name, label, value: String(value || ''), type, required })
const select = (name, label, options) => ({ ...field(name, label, options[0], 'select'), options })
const digit = (name, label, required = true) => field(name, label, '', 'digit', required)
const date = (name, label, value) => field(name, label, value, 'date')
const kinds = ['管路流量', '视频液位', '仪表影像']

function readingFields(kind) {
  const fields = [select('sourceKind', '计量来源', kinds),
    field('instrument', '原仪表或罐体编号'), field('reference', '原始记录编号')]
  fields[0].value = kind
  if (kind !== '仪表影像') {
    const flow = kind === '管路流量'
    const unit = flow ? '（m³）' : '（cm）'
    fields.push(digit('startReading', '起始读数' + unit), digit('endReading', '结束读数' + unit))
    if (flow) fields.push(date('calibration', '校准有效期至'),
      select('condition', '累计表状态', ['无清零或回流', '发生清零或回流']),
      field('fromTime', '泵送开始', '', 'time'), field('toTime', '泵送结束', '', 'time'))
    else fields.push(select('tankSide', '罐体用途', ['供液罐', '接收罐']),
      select('condition', '视频现场条件', ['刻度清晰、液面稳定、姿态正常', '条件不足']),
      field('tankTable', '罐容标定表编号', '', 'text', false),
      digit('fromVolume', '起始刻度对应容积（m³）', false), digit('toVolume', '结束刻度对应容积（m³）', false))
    fields.push(digit('density', '废水密度（kg/m³）', false), field('densityBasis', '密度依据', '', 'text', false))
  }
  fields.push(field('note', '登记说明', '', 'text', false))
  return fields
}

function reportFields(snapshot, row) {
  const types = ['路线偏离', '异常停留', '车辆故障', '其他运输异常']
  if (!row.pumpingAt && row.collected == null && row.pickupStage !== '已核验') {
    types.unshift('类别不符')
    if (row.dispatchId && !(row.cancelReasons || []).some(r => r.source === '驾驶员')) types.unshift('无法收水')
  }
  return [select('type', '异常类型', types), date('day', '发生日期', snapshot.today),
    field('time', '发生时间', (snapshot.asOf || '').slice(11, 16), 'time'),
    field('endTime', '结束时间（可选）', '', 'time', false), field('location', '发生地点'), field('note', '现场情况')]
}

function manifestIds(snapshot, row) {
  return assigned(snapshot)
    .filter(r => r.status === '转移中' && (row.tripNo ? r.tripNo === row.tripNo : r.id === row.id))
    .sort((a, b) => a.stopIndex - b.stopIndex)
    .map(r => r.id)
}

function form(snapshot, row, key, values = {}) {
  switch (key) {
    case 'meterReading': return readingFields(values.sourceKind || kinds[0])
    case 'collect':
      if (row.pickupFlowVersion >= 2) return []
      // Historical forms collect the actual measurement in a single operation.
    case 'verifyPickup': return [field('actual', '本站收水净重（吨）', row.amount, 'digit')]
    case 'upload': return [field('attachment', '现场影像', '', 'photo')]
    case 'reportTransport': return reportFields(snapshot, row)
    default: return []
  }
}

function numeric(name, label, value) {
  const mass = name === 'actual' || name === 'density'
  if (!/^\d+(\.\d+)?$/.test(value) || Number(value) > 100000000) throw new Error('请核对' + label)
  if (mass && (Number(value) <= 0 || (value.split('.')[1] || '').length > 3))
    throw new Error(label + '须大于零，最多保留三位小数')
  return Number(value)
}

// Optimistic locking and the authoritative assignment checks remain on the server.
function command(snapshot, row, key, values = {}) {
  const current = assigned(snapshot).find(r => r.id === row.id)
  if (!current || current.dispatchId !== row.dispatchId ||
      !task(current, snapshot.today).actions.some(a => a.key === key)) throw new Error('任务已变化，请刷新后核对')
  const fields = {}
  for (const f of form(snapshot, current, key, values)) {
    const input = values[f.name] == null ? f.value : values[f.name]
    if (f.type === 'photo') {
      if (!input || !input.name || !/^data:image\/(png|jpeg);base64,.+/.test(input.dataURL))
        throw new Error('请选择 PNG 或 JPEG 现场影像')
      fields.name = input.name
      fields.dataURL = input.dataURL
      fields.purpose = '现场影像'
      continue
    }
    const value = String(input).trim()
    if (!value && f.required) throw new Error('请填写' + f.label)
    if (!value) continue
    if (f.options && !f.options.includes(value)) throw new Error('请核对' + f.label)
    fields[f.name] = f.type === 'digit' ? numeric(f.name, f.label, value) : value
  }
  if (key === 'checkSite' || key === 'startPumping' || fields.actual != null) fields.measurementMode = 'net'
  if (key === 'meterReading') fields.pumpingAt = current.pumpingAt
  if (key === 'reportTransport' && current.dispatchId) fields.dispatchId = current.dispatchId
  if (key === 'ackRoute') fields.noticeId = current.routeNotice.id
  if (key === 'factoryArrival') {
    fields.manifestIds = manifestIds(snapshot, current)
    if (!fields.manifestIds.length) throw new Error('请核对移交清单')
  }
  return { action: key, version: snapshot.version, key: 'dossiers', id: current.id, fields }
}

module.exports = { tasks, form, command, manifestIds }
