// A document entered on the phone cannot grant the driver permission to work.
function qualification(snapshot) {
  const {current, data, today} = snapshot
  const matches = (data.people || []).filter(p => p.role === '驾驶员' &&
    p.name === current.name && p.company === current.company)
  const person = matches.length === 1 ? matches[0] : null
  const expiry = person && person.expiry
  const details = {personId:person && person.id, review:person && person.driverReview || null}
  if (!person || person.status !== '正常' || !expiry) return {...details,valid:false, label:'资质待核验'}
  if (expiry < today) return {...details,valid:false, label:'资质已过期', expiry}
  return {...details,valid:true, label:'资质正常', expiry}
}

function identity(values) {
  const name = (values.name || '').trim()
  const company = (values.company || '').trim()
  const mobile = (values.mobile || '').trim()
  if (!name || !company) throw new Error('请填写驾驶员姓名和所属承运单位')
  if (!/^1[3-9]\d{9}$/.test(mobile)) throw new Error('请填写 11 位驾驶员手机号')
  return {name, company, mobile}
}

function documents(longTerm) {
  const field = (name, label, type = 'text') => ({name, label, type, required:true, value:''})
  return [
    {...field('identityNo', '身份证号码'), group:'身份信息'},
    {...field('licenseFront', '驾驶证主页照片', 'photo'), group:'机动车驾驶证'},
    field('licenseBack', '驾驶证副页照片', 'photo'),
    field('licenseName', '驾驶证姓名'),
    field('licenseNo', '驾驶证号码'),
    field('vehicleType', '准驾车型'),
    field('issued', '初次领证日期', 'date'),
    field('licenseStart', '有效起始日期', 'date'),
    {...field('longTerm', '是否长期有效', 'select'), options:['否','是'], value:'否'},
    ...(longTerm === '是' ? [] : [field('licenseEnd', '有效截止日期', 'date')]),
    {...field('certificate', '从业资格证照片', 'photo'), group:'从业资格证'},
    field('certificateNo', '从业资格证号'),
    field('category', '从业资格类别'),
    field('certificateStart', '有效起始日期', 'date'),
    field('certificateEnd', '有效截止日期', 'date'),
  ]
}

// The preview has no OCR provider. Only explicit demo requests can add sample text.
function demoRecognition(kind, values, images, snapshot) {
  const year = Number(snapshot.today.slice(0,4))
  const license = kind === 'licenseBack'
  if (license && (!images.licenseFront || !images.licenseBack)) throw new Error('请先选择驾驶证主页和副页照片')
  if (!license && !images.certificate) throw new Error('请先选择从业资格证照片')
  const sample = license ? {
    licenseName:snapshot.current.name, licenseNo:'模拟驾驶证-001', vehicleType:'B2',
    issued:(year - 9) + '-01-01', licenseStart:(year - 3) + '-01-01',
    licenseEnd:(year + 3) + '-01-01', longTerm:'否',
  } : {
    certificateNo:'模拟资格证-001', category:'道路货物运输驾驶员',
    certificateStart:(year - 2) + '-01-01', certificateEnd:(year + 4) + '-01-01',
  }
  const next = {...values}
  for (const key of Object.keys(sample)) if (!next[key]) next[key] = sample[key]
  return next
}

function validateDocuments(values, images, snapshot) {
  let group
  for (const item of documents(values.longTerm)) {
    if (item.group) group = item.group
    if (item.type === 'photo') {
      if (!images[item.name]) throw new Error('请拍照上传' + item.label)
      continue
    }
    const value = (values[item.name] || '').trim()
    if (!value) throw new Error('请填写' + group + '的' + item.label)
    if (item.type === 'date') {
      const date = new Date(value + 'T00:00:00Z')
      if (isNaN(date.getTime()) || date.toISOString().slice(0,10) !== value)
        throw new Error('请核对' + group + '的' + item.label + '，格式为 YYYY-MM-DD')
    }
  }
  if (!/^\d{17}[\dXx]$/.test(values.identityNo.trim())) throw new Error('请核对 18 位身份证号码')
  if (values.licenseName.trim() !== snapshot.current.name) throw new Error('驾驶证姓名与当前驾驶员不一致')
  if (values.issued > values.licenseStart) throw new Error('初次领证日期不能晚于驾驶证有效起始日期')
  for (const [label, start, end] of [
    ['驾驶证', values.licenseStart, values.longTerm === '是' ? null : values.licenseEnd],
    ['从业资格证', values.certificateStart, values.certificateEnd],
  ]) {
    if (start > snapshot.today || (end && end < snapshot.today)) throw new Error(label + '不在有效期内')
  }
}

function matchOrder(row, result) {
  const code = String(result || '').trim()
  return !!code && (code === row.id || code === row.manifestNo)
}

// Amounts in the platform are tonnes with a precision of one kilogram.
function difference(amount, actual) {
  if (!/^\d+(\.\d{1,3})?$/.test(String(actual)) || Number(actual) <= 0) return null
  const kg = Math.round(Number(actual) * 1000) - Math.round(Number(amount) * 1000)
  return {changed:kg !== 0, label:(kg > 0 ? '+' : '') + (kg / 1000) + ' 吨',
    comparison:kg === 0 ? '与申请量一致' : (kg > 0 ? '多 ' : '少 ') + Math.abs(kg) / 1000 + ' 吨'}
}

function locationText(position) {
  if (!position || !Number.isFinite(position.latitude) || !Number.isFinite(position.longitude)) return ''
  return position.latitude.toFixed(6) + ', ' + position.longitude.toFixed(6) + '（WGS84）'
}

function checkInText(record) {
  if (!record) return ''
  return (locationText(record) || '人工核对，未获取定位') + (record.exception ? ' · ' + record.exception : '')
}

module.exports = {qualification, identity, documents, demoRecognition, validateDocuments, matchOrder, difference, locationText, checkInText}
