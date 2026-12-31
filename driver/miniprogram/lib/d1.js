const {qualification, difference, checkInText, matchOrder} = require('./driver-fields')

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
  } else if (row.pickupFlowVersion >= 2 && row.pickupStage === '已到达') {
    add('verifyPickup', '登记实测量')
  } else if (!photo) add('upload', '上传现场影像')
  else if (!row.tripNo || (row.handoverAt && !pendingObjection(row))) add('collect', '确认收水')
}

function pendingObjection(row) {
  return row.handoverDecision === '交接异议' && row.handoverReview !== '已办结'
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
      if (row.pickupStage === '已核验' && row.tripNo) {
        if (!row.evidence || !row.evidence.photo) hint = '请上传本站现场影像，供产废企业核对。'
        else if (pendingObjection(row)) hint = '产废企业对交接有异议，请先核实本站记录。'
        else if (!row.handoverAt) hint = '现场影像已上传，等待产废企业认可实测量。'
      }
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
  return { ...row, stage, hint, actions, proof:meterProof(row), deviation:difference(row.amount, row.verifiedAmount || row.collected),
    siteLocation:checkInText(row.siteCheckIn), factoryLocation:checkInText(row.factoryCheckIn) }
}

function priority(row) {
  if (row.legacyPickup) return 3
  if (row.actions.some(a => a.key !== 'reportTransport')) return 0
  if (row.status === '待转移' || row.status === '转移中') return 1
  return 2
}

function tasks(snapshot) {
  if (!qualification(snapshot).valid) return []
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

function proofNote(row) {
  return ['计量凭证', row.dispatchId || row.tripNo || row.id, row.pumpingAt || row.arrivedAt].filter(Boolean).join(' · ')
}

function meterProof(row) {
  return (row.files || []).find(f => f.role === '驾驶员' && f.purpose === '其他佐证' && f.note === proofNote(row)) || null
}

function supportsScan(row, key) {
  return key === 'checkSite' || (key === 'verifyPickup' && !row.meteringVersion)
}

function typeField(row) {
  const options = [row.waterType, '清洗废水', '检测废水', '研磨废水', '其他废水']
  return select('actualType', '驾驶员登记实际废水类别', [...new Set(options)])
}

function form(snapshot, row, key, values = {}) {
  switch (key) {
    case 'checkSite': return values.scanned || values.actualType ? [typeField(row)] : []
    case 'arrivePickup':
    case 'factoryArrival': {
      const factory = key === 'factoryArrival'
      return values.match === '地点不符' ? [field('exception', factory ? '到厂异常说明' : '到站异常说明')] : []
    }
    case 'meterReading': return readingFields(values.sourceKind || kinds[0])
    case 'collect':
      if (row.pickupFlowVersion >= 2) return []
      // Historical forms collect the actual measurement in a single operation.
    case 'verifyPickup': {
      const inputs = supportsScan(row, key) && (values.scanned || values.actualType) ? [typeField(row)] : []
      inputs.push(field('actual', '本站收水净重（吨）', row.amount, 'digit'))
      if (values.supplement || values.proof || values.reason || values.opinion) {
        const deviation = difference(row.amount, values.actual)
        if (deviation && deviation.changed) inputs.push(field('reason', '现场偏差原因', '', 'text', false),
          field('opinion', '驾驶员核量意见', '', 'text', false))
        if (key === 'verifyPickup' && !meterProof(row)) inputs.push(field('proof', '计量凭证', '', 'photo', false))
      }
      return inputs
    }
    case 'upload': return [field('attachment', '现场影像', '', 'photo')]
    case 'reportTransport': {
      const inputs = reportFields(snapshot, row)
      if (row.siteMismatch && inputs[0].options.includes('类别不符')) inputs[0].value = '类别不符'
      return inputs
    }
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
  if (!qualification(snapshot).valid || !current || current.dispatchId !== row.dispatchId ||
      !task(current, snapshot.today).actions.some(a => a.key === key)) throw new Error('任务已变化，请刷新后核对')
  if (supportsScan(current, key) && values.scanned && !matchOrder(current, values.scanned))
    throw new Error('扫描的二维码与本站订单不一致')
  const fields = {}
  for (const f of form(snapshot, current, key, values)) {
    const input = values[f.name] == null ? f.value : values[f.name]
    if (f.type === 'photo') {
      if (!f.required && !input) continue
      const example = snapshot.practice && input && input.sample === true
      if (!input || !input.name || (!example && !/^data:image\/(png|jpeg);base64,.+/.test(input.dataURL)))
        throw new Error('请选择 PNG 或 JPEG ' + f.label)
      if (f.name === 'proof') continue
      fields.name = input.name
      fields.dataURL = input.dataURL
      fields.purpose = '现场影像'
      continue
    }
    const value = String(input).trim()
    if (!value && f.required) throw new Error('请填写' + f.label)
    if (!value) continue
    if (f.options && !f.options.includes(value)) throw new Error('请核对' + f.label)
    if (!['reason','opinion','match','exception'].includes(f.name))
      fields[f.name] = f.type === 'digit' ? numeric(f.name, f.label, value) : value
  }
  if (key === 'arrivePickup' || key === 'factoryArrival') {
    fields.match = values.match === '地点不符' ? '地点不符' : '地点相符'
    if (values.point) fields.position = {latitude:values.point.latitude, longitude:values.point.longitude}
    if (fields.match === '地点不符') fields.exception = values.exception.trim()
  }
  if (key === 'checkSite') fields.actualType = fields.actualType || current.waterType
  if (key === 'verifyPickup' && fields.actualType) {
    if (fields.actualType !== current.waterType) throw new Error('废水类别不一致，请先上报异常')
    delete fields.actualType
  }
  if (fields.actual != null && difference(current.amount, fields.actual).changed) {
    const reason = (values.reason || '').trim(), opinion = (values.opinion || '').trim()
    const note = [reason && '偏差原因 · ' + reason, opinion && '驾驶员意见 · ' + opinion].filter(Boolean).join(' / ')
    if (note) fields.note = note
  }
  if (key === 'checkSite' || key === 'startPumping' || fields.actual != null) fields.measurementMode = 'net'
  if (key === 'meterReading') fields.pumpingAt = current.pumpingAt
  if (key === 'reportTransport' && current.dispatchId) fields.dispatchId = current.dispatchId
  if (key === 'ackRoute') fields.noticeId = current.routeNotice.id
  if (key === 'factoryArrival') {
    fields.manifestIds = manifestIds(snapshot, current)
    if (!fields.manifestIds.length) throw new Error('请核对移交清单')
  }
  return { action: key, version: snapshot.version, account:snapshot.current.account, key: 'dossiers', id: current.id, fields }
}

// One attachment per platform action. Reuse a completed upload if the measurement needs a retry.
function proofCommand(measurement, row, proof) {
  if (!proof || measurement.action !== 'verifyPickup' || measurement.id !== row.id || meterProof(row)) return null
  const {name, dataURL} = proof
  return {action:'upload', version:measurement.version, account:measurement.account, key:'dossiers', id:row.id,
    fields:{purpose:'其他佐证', note:proofNote(row), name, dataURL}}
}

module.exports = { tasks, form, command, manifestIds, supportsScan, proofCommand }
