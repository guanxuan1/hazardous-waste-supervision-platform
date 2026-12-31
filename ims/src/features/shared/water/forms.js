import { routeChoices, routePicker } from './dispatchRoutes.js'
import { openWaterHub } from './hub'
import { bindTemplate } from './papers.js'
import { field } from '../record-controls.js'
import { availableParents, planBalance } from './records.js'
import { annualLines, contractLines, options, profileLines } from './lines.js'

const text = (key, label, value = '', extra = {}) => field(key, label, 'text', value, extra)
const choose = (key, label, options, value = '', extra = {}) => field(key, label, 'select', value, { options, ...extra })
const tonnes = (key, label) => field(key, label + '（吨）', 'number', '', { min: 0.001, step: 0.001 })
const note = (label) => field('note', label, 'textarea')
const date = (key, label, day, extra) => field(key, label, 'date', day, extra)
const view = (key, label, value, extra = {}) => text(key, label, value, { displayOnly: true, required: false, ...extra })
export const categories = {
  closure: ['企业注销', '先办结有效合同、未完成作业、对账和工单，再提交注销申请。'],
  filing: ['报备', '沿用入驻登记信息，补充环保手续及分类批复水量。'],
  change: ['信息变更', '核对企业原档案和变更材料，保留历次审核记录。'],
  agreement: ['转移合同', '选择处置企业，填写有效期和各类签订量，上传双方签署的合同。'],
  annual: ['年度转移计划', '选择生效合同，按类别填写年度计划量。'],
  pickup: ['收运申请', '按已批计划选择一种废水，核对站点、水量及预约时段。'],
  manifest: ['收水联单', '按联单号或车次查阅现场交接、整车接收和对账记录。'],
  outlet: ['处理去向', '按接收记录查询处理结果及回执。'],
}

function timeRange(slot, label) {
  const legacy = { 上午: '08:00–12:00', 下午: '14:00–18:00', 全天: '08:00–18:00' }
  const [start, end] = (legacy[slot] || slot || '').split(/[–-]/)
  return [field('slotStart', label + '开始', 'time', start), field('slotEnd', label + '结束', 'time', end)]
}

function readSlot(values, key) {
  const {slotStart, slotEnd} = values
  if (slotStart && slotEnd && slotEnd <= slotStart) throw Error('结束时间须晚于开始时间')
  if (!!slotStart !== !!slotEnd) throw Error('请同时填写起止时间')
  values[key] = slotStart ? slotStart + '–' + slotEnd : ''
  delete values.slotStart
  delete values.slotEnd
}

function details(c, kind, targets, row) {
  switch (kind) {
    case 'closure': return [note('注销原因')]
    case 'filing':
      return [
        text('creditCode', '统一社会信用代码', '', { maxlength: 18, pattern: '[A-Za-z0-9]{18}' }),
        text('permit', '环评批复编号', '', { required: false }),
        text('permitNo', '排污证编号', '', { required: false }),
        date('permitExpiry', '排污证到期时间', '', { required: false }),
      ]
    case 'agreement':
      return [
        choose('destination', '处置企业', targets, targets.length === 1 ? targets[0] : ''),
        text('reference', '合同编号', '', {required:false, placeholder:'留空自动编号'}),
        date('start', '生效日期', c.today),
        date('expiry', '有效期至', anniversary(c.today)),
        field('explanation', '超量说明', 'textarea', '', { required: false }),
      ]
    case 'annual':
      return [text('year', '计划年度', c.today.slice(0, 4), { pattern: '[1-9][0-9]{3}', maxlength: 4 }),
        field('explanation','计划超量说明','textarea','',{required:false,full:true,
          hint:'暂存后上传超量证明，由监管员核对。'})]
    case 'pickup':
      return [
        choose('waterType', '废水类别', []),
        choose('station', '收运站点', []),
        tonnes('amount', '申请量'),
        date('day', '预约日期', c.today),
        ...timeRange(row.slot, '预约'),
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

function matchingPlans(c,row,year,parent,types) {
  return c.data.dossiers.filter(r=>r.kind==='annual' && r.id!==row.id && r.year===year && r.parent===parent &&
    ['审核中','通过审核'].includes(r.status) && (r.planLines?.length?r.planLines:[r]).some(s=>types.includes(s.waterType)))
}

function bindAnnual(editor,c,row,parents) {
  const read=annualLines(editor,row.id?row:{},parents)
  const {parent,year,explanation}=editor.elements
  const context=document.createElement('div')
  context.className='field full'
  parent.parentElement.after(context)
  const update=()=>{
    const agreement=parents.find(r=>r.id===parent.value)
    context.replaceChildren()
    if (agreement) {
      const hint=document.createElement('small')
      hint.textContent=[agreement.company,agreement.destination,agreement.start+' 至 '+agreement.expiry].join(' · ')
      context.append(hint)
    }
    const lines=read().planLines
    const existing=matchingPlans(c,row,year.value,parent.value,lines.map(s=>s.waterType))
    for (const plan of existing) {
      const jump=document.createElement('button')
      jump.type='button'
      jump.className='btn compact'
      jump.textContent='打开原计划 '+plan.id+' · '+plan.status
      jump.onclick=()=>openWaterHub('annual',plan.id)
      context.append(jump)
    }
    editor.querySelector('[type=submit]').disabled=!!existing.length
    explanation.disabled=explanation.parentElement.hidden=!editor.querySelector('.ww-quota.ww-warn')
  }
  editor.addEventListener('input',update)
  parent.addEventListener('change',update)
  update()
  return read
}

function bindPickup(editor, c, parents, row) {
  const { parent, waterType, day, station, amount } = editor.elements
  const hint = document.createElement('small')
  const balance = document.createElement('small')
  parent.after(hint)
  waterType.after(balance)
  let source = []
  const update = () => {
    const plan = parents.find(r => r.id === parent.value)
    const agreement = c.data.dossiers.find(r => r.id === plan?.parent)
    const org = c.data.companies.find(o => o.name === plan?.company)
    const sites = c.data.sites.filter(s => s.company === plan?.company)
    const active = sites.filter(s => s.status === '正常')
    const choices = active.map(s => new Option(s.name + ' · ' + s.id, s.id))
    if (org?.address && !sites.length) choices.push(new Option(org.address, org.address))
    station.replaceChildren(...(choices.length === 1 ? [] : [new Option(choices.length ? '请选择收运站点' : '暂无有效站点', '')]), ...choices)
    if (plan && plan.id === row.parent && row.station) {
      const selected = row.stationId || active.find(s => s.name === row.station)?.id || row.station
      if (choices.some(o => o.value === selected)) station.value = selected
    }
    source = plan?.planLines?.length ? plan.planLines : plan ? [plan] : []
    waterType.innerHTML = (source.length === 1 ? '' : '<option value="">请选择计划明细</option>') + options(source.map(r => r.waterType))
    if (plan && plan.id === row.parent && row.waterType) waterType.value = row.waterType
    hint.textContent = plan ? [agreement?.reference, agreement?.expiry && '有效至 ' + agreement.expiry].filter(Boolean).join(' · ') : ''
    if (plan && agreement) {
      day.min = [plan.year + '-01-01', agreement.start || ''].sort().at(-1)
      day.max = [plan.year + '-12-31', agreement.expiry].sort()[0]
      if (day.value < day.min || day.value > day.max) day.value = day.min
    }
    refresh()
  }
  const refresh = (event) => {
    const line = source.find(r => r.waterType === waterType.value)
    if (!line) { balance.textContent = ''; return }
    if (event?.target !== amount && !row.id && station.options.length > 1) {
      const last = c.data.dossiers.filter(r => r.kind === 'pickup' && r.parent === parent.value &&
        r.waterType === waterType.value && r.stationId && (r.submittedAt || r.collected!=null) &&
        !['草稿','退回修改','已拒收','已终止'].includes(r.status))
        .sort((a,b) => String(b.submittedAt||b.collectedAt||b.collectDay).localeCompare(String(a.submittedAt||a.collectedAt||a.collectDay)) ||
          b.id.localeCompare(a.id))[0]
      station.value = last && Array.from(station.options).some(o => o.value === last.stationId) ? last.stationId : ''
    }
    const { sent, pending, left } = planBalance(c.data.dossiers, parent.value, line, row.id)
    const over = left != null && Number(amount.value) * 1000 > left
    balance.classList.toggle('ww-warn', over)
    balance.textContent = '已运 ' + sent / 1000 + ' 吨 · 预占 ' + pending / 1000 +
      ' 吨 · 可用 ' + (left == null ? '待核' : left / 1000 + ' 吨') + (over ? ' · 超出可用量' : '')
  }
  amount.oninput = waterType.onchange = refresh
  parent.onchange = update
  update()
}

export function editSheet(c, kind, row = {}) {
  const units = (type) => c.data.companies.filter((o) => o.status === '正常' && o.type === type)
  const targets = units('处置单位').map((o) => o.name)
  const producers = units('产废企业')
  const parents = availableParents(c, kind).filter((p) => !row.company || p.company === row.company)
  const linked = ['annual', 'pickup'].includes(kind)
  const choices = parents.map((p) => ({
    value: p.id,
    label: [p.reference || p.id, p.destination, p.year || p.expiry].filter(Boolean).join(' · '),
  }))
  const orgs = kind === 'agreement' ? parents.map((p) => p.company) : producers.map((u) => u.name)
  const company = row.company || c.actorCompany || (orgs.length === 1 ? orgs[0] : '')
  const parent = row.parent || (choices.length === 1 ? choices[0].value : '')
  const org = linked
    ? choose('parent', kind === 'annual' ? '转移合同' : '年度转移计划', choices, parent)
    : choose('company', '产废企业', row.company ? [row.company] : orgs, company)
  const fields = [{ ...org, full: true }, ...details(c, kind, targets, row)]
  const preset = fields.map(f => ({ ...f, value: row[f.key] ?? f.value }))
  let read = () => ({})
  const editor = c.form(
    (row.id ? '修改' : '新增') + categories[kind][0],
    preset,
    (values) => {
      const prior = linked && parents.find((p) => p.id === values.parent)
      const data = { ...values, ...read(), kind, company: prior ? prior.company : values.company }
      if (kind === 'agreement') data.templateVersion = editor.elements.destination.dataset.version
      if (kind === 'pickup') readSlot(data, 'slot')
      return c.act('save', 'dossiers', row.id || '', data)
    },
    '暂存',
  )
  editor.classList.add('ww-editor')
  if (!linked && company && (orgs.length === 1 || row.company) && editor.elements.company.value === company) {
    editor.elements.company.parentElement.hidden = true
  }
  const marker = document.createElement('span')
  marker.className = 'ww-end'
  editor.querySelector('.formFields').append(marker)
  for (const ctrl of editor.querySelectorAll('[required]')) {
    if (!['company', 'parent'].includes(ctrl.name)) ctrl.required = false
  }
  editor.querySelector('.formFields').insertAdjacentHTML('beforebegin',
    '<p class="ww-help">带星号的项目可在提交前补齐。</p>')
  if (row.returnItems || row.returnReason) {
    const reason = document.createElement('p')
    reason.className = 'ww-warn'
    reason.textContent = '待补正 · ' + [row.returnItems,row.returnReason].filter(Boolean).join(' · ')
    editor.prepend(reason)
    for (const el of editor.querySelectorAll('.field')) {
      const label = el.querySelector('label')?.textContent.replace(/\s*\*$/,'')
      if (label && reason.textContent.includes(label)) el.classList.add('ww-needed')
    }
  }
  if (kind === 'filing') {
    const fill = () => {
      const org = producers.find(u => u.name === editor.elements.company.value)
      const credit = editor.elements.creditCode
      credit.value = org?.creditCode || row.creditCode || ''
      credit.disabled = credit.parentElement.hidden = !!org?.creditCode
    }
    fill()
    editor.elements.company.onchange = fill
    read = profileLines(editor, c.data, row)
  } else if (kind === 'agreement') {
    const { start, expiry, reference } = editor.elements
    if (row?.status === '退回修改' && row.reference) reference.readOnly = true
    start.onchange = () => { expiry.min = start.value; expiry.value = anniversary(start.value) }
    expiry.min = start.value
    bindTemplate(c, editor)
    read = contractLines(editor, row, () => parents.find(p => p.company === editor.elements.company.value))
  } else if (kind === 'annual') read = bindAnnual(editor,c,row,parents)
  else if (kind === 'pickup') bindPickup(editor, c, parents, row)
}

function scheduledSlot(value) {
  const legacy = { 上午:'00:00–12:00', 下午:'12:00–24:00', 全天:'00:00–24:00' }
  return legacy[value] || (value || '').replace('-', '–')
}

export function vehiclesFor(c, r) {
  const day = r.workDay || r.day
  const slot = scheduledSlot(r.workSlot)
  return c.data.vehicles.flatMap(v => {
    if (r.plate===v.plate || v.waterTypes?.length && !v.waterTypes.includes(r.waterType) || (c.today && day < c.today)) return []
    if (v.status !== '在线' || v.expiry < day || !v.driver || r.canDispatch && !c.dispatchPlates?.includes(v.plate)) return []
    const { availableFrom: from, availableTo: to } = v
    if ((from || to) && (!from || !to || slot.length !== 11 || slot.slice(0,5) < from || slot.slice(6) > to)) return []
    const driver = c.data.people?.find(p => p.name === v.driver && p.role === '驾驶员')
    if (driver && (driver.company !== r.destination || driver.status !== '正常' || driver.expiry < day)) return []
    const overlapping = c.data.dossiers.filter(s => {
      if ((s.id && s.id===r.id) || !s.tripNo || (s.plate !== v.plate && s.driver !== v.driver) || s.workDay !== day || !['待转移','转移中'].includes(s.status)) return false
      const other = scheduledSlot(s.workSlot)
      return other.length !== 11 || slot.length !== 11 || (slot.slice(0,5) < other.slice(6) && other.slice(0,5) < slot.slice(6))
    })
    const trips = new Set(overlapping.map(s => s.tripNo))
    // Reserving a place on a trip consumes capacity alongside all its stops, even in other time windows.
    const stops = trips.size ? c.data.dossiers.filter(s => trips.has(s.tripNo) && (!s.id || s.id!==r.id)) : []
    if (stops.some(s => s.plate !== v.plate || s.tripNo !== stops[0].tripNo || s.status !== '待转移' || s.pickupStage !== '待接单' || s.shareAllowed===false || r.shareAllowed===false ||
      s.driver !== v.driver || s.destination !== r.destination || s.waterType !== r.waterType)) return []
    const load = stops.reduce((sum,s) => sum + Math.round(s.amount * 1000), Math.round(r.amount * 1000))
    if (load > Math.round(v.capacity * 1000)) return []
    const registered = v.volume != null && v.volume !== ''
    if (stops.length && !registered) return []
    if (stops.some(s => registered ? !s.volumeChecked || !s.volumeSource || !s.estimatedVolume : s.estimatedVolume != null)) return []
    const remaining = registered
      ? stops.reduce((litres,s) => litres - Math.round(s.estimatedVolume * 1000), Math.round(v.volume * 1000)) / 1000
      : null
    if (registered && !(remaining > 0)) return []
    const routes=routeChoices(c.data,v,stops,r)
    if (!routes.length) return []
    return [{
      routes, value: v.plate, tripNo: stops[0]?.tripNo, remaining,
      label: [v.plate, v.driver + (v.plate === c.demoDriverPlate ? '（司机演示窗口）' : ''), '核载 ' + v.capacity + ' 吨', registered ? '剩余罐容 ' + remaining + ' m³' : '罐容未核', stops.length ? stops[0].tripNo + ' 共 ' + (stops.length+1) + ' 站' : '新车次'].join(' · '),
    }]
  })
}

export function processSheet(c, r, action, title) {
  const fields = []
  const pickup = r.kind === 'pickup'
  const assignment = action === 'dispatchPickup' || action === 'reassignPickup'
  const vehicles = assignment ? vehiclesFor(c, r) : []
  const manifestIds = []
  const handover = ['confirmHandover','disputeHandover'].includes(action)
  const confirmed = action === 'collect' && r.pickupFlowVersion >= 2
  const verify = action === 'verifyPickup' || (action === 'collect' && !confirmed)
  const onSite = action === 'checkSite' || action === 'startPumping'
  if (pickup && ['approve','requestCheck','submit','reply','confirmSlot','declineSlot','dispatchPickup','acceptPickup','arrivePickup'].includes(action)) {
    fields.push(
      view('station', '收运站点', r.station || r.company),
      view('waterType', '废水类别与申请量', r.waterType + ' · ' + r.amount + ' 吨'),
      view('reserved', '预约时段', r.day + ' · ' + r.slot),
      view('destination', '处置企业', r.destination),
    )
    if (r.workDay && action !== 'reply') fields.push(view('scheduled', '作业时段', r.workDay + ' · ' + r.workSlot))
    if (r.plate) fields.push(view('plate', '车牌及驾驶员', r.plate + ' · ' + r.driver))
  }
  if (action === 'reassignPickup') fields.push(
    view('previous','转出车次与站点',[r.tripNo,r.plate,r.station||r.company].join(' · ')),note('改派原因'))
  if (assignment) fields.push(choose('plate','车辆与驾驶员', vehicles, vehicles.length === 1 ? vehicles[0].value : '', {
    full: true, hint: vehicles.length ? '请核对车辆、驾驶员及站序。无罐容资料时仅支持单站核载。' : '暂无符合排班、去向和运力要求的车辆。请协调运力后重试。',
  }))
  if (vehicles.some(v => v.remaining != null)) fields.push(
    field('estimatedVolume', '本站预计体积（m³）', 'number', '', {min:0.001, step:0.001}),
    text('volumeSource', '预计体积依据', '', {hint:'按实际体积资料填写，不直接用吨数换算。'}),
  )
  if (action === 'requestCheck') fields.push(choose('authorized','核查通过且申请内容未变时',
    [{value:'manual',label:'由我确认提交'},{value:'auto',label:'授权系统直接提交给处置企业'}], 'manual', {full:true}))
  if (action === 'reply') fields.push(date('workDay', '作业日期', r.workDay || r.day), ...timeRange(r.workSlot || r.slot,'作业'))
  if (confirmed || handover) {
    fields.push(
      view('verifiedType', '现场废水类别', r.verifiedType || r.collectType || r.waterType),
      view('expectedAmount','申请量（吨）',r.amount),
      view('verifiedAmount', '本站实测量（吨）', r.verifiedAmount ?? r.collected),
      view('verifiedSource', '现场计量来源', r.verifiedSource || r.collectSource),
    )
    if (r.differenceReason) fields.push(view('differenceReason','偏差原因',r.differenceReason))
    if (r.driverOpinion) fields.push(view('driverOpinion','驾驶员意见',r.driverOpinion))
    if (r.handoverDecision) fields.push(view('handoverDecision','企业意见',r.handoverDecision))
    if (r.preWeigh && r.afterWeight != null) fields.push(view('weights','前后称重（吨）',r.preWeigh.weight + ' → ' + r.afterWeight),
      view('preSource','接水前凭证',r.preWeigh.sourceLabel))
  }
  if (onSite || verify) {
    fields.push(
      view('station', '收运站点', r.station || r.company),
      view('vehicle', '车牌及驾驶员', [r.plate, r.driver].filter(Boolean).join(' · ')),
      view('expectedType', '联单废水类别', r.waterType, {
        hint: action === 'checkSite' ? '站点或类别不符时，请取消并上报异常。' : '',
      }),
      view('expectedAmount', '本站申请量（吨）', r.amount),
    )
    if (verify) fields.push({ ...tonnes('actual', '本站收水净重'), value: r.amount, full: true,
      hint: '已带入申请量，请按本站实际收水净重核对或修改。' })
  }
  if (action === 'receive') {
    const trip = r.tripNo ? c.data.dossiers.filter(s => s.tripNo === r.tripNo).sort((a,b) => a.stopIndex - b.stopIndex) : [r]
    manifestIds.push(...trip.map(s => s.id))
    if (r.factoryAt) fields.push(view('arrival','到厂打卡',r.factoryAt),view('handoff','移交清单','已核对 ' + trip.length + ' 站'))
    fields.push(
      view('vehicle','车次与车牌',[r.tripNo,r.plate].filter(Boolean).join(' · ')),
      view('destination','处置企业及类别',[r.destination,r.waterType].filter(Boolean).join(' · ')),
      ...trip.map((s,i) => view('stop' + i,'第 ' + (i+1) + ' 站 · ' + s.id, [s.station || s.company, s.collected + ' 吨'].join(' · '))),
      date('actualDay','接收日期', c.today, {min: trip.map(s => s.collectDay).sort().at(-1), max:c.today}),
      tonnes('actual','整车实收量'),
      text('sourceLabel', '到厂称重凭证号', '', {full:true, hint:'每车只接收一次，按各站实测收运量对账。'}),
    )
  }
  if (r.kind==='annual' && ['approve','submit'].includes(action)) {
    const lines=r.planLines?.length?r.planLines:[r]
    const duplicate=matchingPlans(c,r,r.year,r.parent,lines.map(line=>line.waterType))[0]
    if (duplicate) return openWaterHub('annual',duplicate.id)
    if (r.exceeds || r.overContract) {
      fields.push(...lines.filter(line=>line.overLimit || line.overContract).map((line,i)=>
        view('excess'+i,line.waterType,[line.amount+' 吨',line.overLimit && '超过批复量 '+line.limit+' 吨',
          line.overContract && '超过签订量 '+line.contractAmount+' 吨'].filter(Boolean).join(' · '))),
        view('reason','企业超量说明',r.explanation||'请补充说明'),
        view('proof','超量证明',(r.files||[]).filter(f=>f.purpose==='超量证明'&&!f.supersededBy).map(f=>f.name).join('、')||'请上传证明'))
      if (action==='approve') fields.push(note('核对说明与证明后的审批意见'))
    }
  }
  if (action === 'approve' && r.kind === 'closure') {
    fields.push(choose('acknowledge','核对注销影响',['已核定主体，确认注销后账号停用']),note('核定依据'))
  }
  if (action === 'reject') {
    if (!pickup && r.kind !== 'agreement') fields.push(text('returnItems', '需补正的项目', '', {required:false, full:true}))
    fields.push(note(pickup ? '拒收原因' : r.kind === 'agreement' ? '拒签原因' : '退回原因'))
  }
  if (action === 'returnPickup') fields.push(note('退回原因及补正要求'))
  if (action === 'cancel') fields.push(note('注销原因'))
  if (action === 'disputeHandover' || action === 'disputeBill') fields.push(note('异议依据'))
  if (action === 'reviewBill') fields.push(note('核实结果与依据'))
  if (!fields.length) fields.push(view('record','办理对象', [r.company,r.reference || r.waterType || r.name].filter(Boolean).join(' · ')))
  const editor = c.form(title + ' · ' + r.id, fields, (v) => {
    if (onSite) return c.act(action, 'dossiers', r.id, {measurementMode:'net'})
    if (verify) return c.act(action, 'dossiers', r.id, {measurementMode:'net', actual:v.actual})
    if (action === 'receive') Object.assign(v, { manifestIds, plate: r.plate })
    if (action === 'reply') readSlot(v, 'workSlot')
    if (action === 'requestCheck') v.authorized = v.authorized === 'auto'
    if (assignment) {
      const selected = vehicles.find(item => item.value === v.plate)
      if (selected?.tripNo) v.tripNo = selected.tripNo
      if (action==='reassignPickup') v.dispatchId=r.dispatchId
      if (editor.dataset.plan==='yes') return c.act('planRoute','dossiers',r.id,v)
    }
    return c.act(action, 'dossiers', r.id, v)
  }, title)
  if (!editor) return
  editor.classList.add('ww-editor')
  if (assignment && editor.elements.estimatedVolume) {
    const { plate, estimatedVolume, volumeSource } = editor.elements
    const syncVolume = () => {
      const left = vehicles.find(v => v.value === plate.value)?.remaining
      for (const input of [estimatedVolume, volumeSource]) {
        input.required = left != null
        input.disabled = input.parentElement.hidden = left == null
      }
      estimatedVolume.max = left ?? ''
    }
    plate.addEventListener('change', syncVolume)
    syncVolume()
  }
  if (assignment) routePicker(editor, vehicles, action === 'dispatchPickup' && r.canManageTransport, r,
    action === 'dispatchPickup' ? c.demoDriverPlate : undefined)
  if (assignment && !vehicles.length) editor.querySelector('[type=submit]').disabled = true
}
