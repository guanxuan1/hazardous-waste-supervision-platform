import { btn } from '../../components/operations/ui.js'
import { field } from '../shared/record-controls.js'
import { types } from '../workspace/classifications.js'
import './demo-pc.css'

export const isDemo = (c, b) => c.demoPc === true && b?.demoBatch === true
const periods = ['08:00–10:00', '10:00–12:00', '12:00–14:00', '14:00–16:00', '16:00–18:00']
const kinds = ['scale', 'level', 'flow', 'duration', 'gps']

// Keep the values being signed visible. Only optional edits go behind the disclosure.
export function demoForm(c, title, fields, submit, action, summary, edit = [], manual) {
  const form = c.form(title, fields, submit, action)
  if (!form) return
  const grid = form.querySelector('.formFields')
  const overview = document.createElement('div')
  overview.className = 'pc-overview'
  const update = () => {
    const lines = summary(form.elements)
    overview.replaceChildren(...lines.filter(Boolean).map(line => {
      const p = document.createElement('p')
      p.textContent = line
      return p
    }))
  }
  update()
  grid.before(overview)
  form.addEventListener('input', update)
  form.addEventListener('change', update)
  if (edit.length || manual) {
    const details = document.createElement('details')
    details.className = 'pc-options'
    const label = document.createElement('summary')
    label.textContent = edit.length ? '查看或调整带入项' : '其他办理方式'
    const content = document.createElement('div')
    content.className = 'formFields'
    details.append(label, content)
    grid.after(details)
    for (const name of edit) {
      const control = form.elements.namedItem(name)
      control.addEventListener('invalid', () => { details.open = true })
      if (!control.checkValidity()) details.open = true
      content.append(control.closest('.field'))
    }
    if (manual) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'btn ghost'
      button.textContent = manual.label
      button.onclick = manual.open
      details.append(button)
    }
  }
  const focus = grid.querySelector('input:enabled,select:enabled,textarea:enabled') ||
    form.querySelector('details[open] :invalid') || form.querySelector('[type=submit]')
  focus?.focus({ preventScroll:true })
  return form
}

export function appointment(c, site, day) {
  const targets = c.data.companies.filter(o => o.type === '处置单位' && o.status === '正常').map(o => o.name)
  const contracts = c.data.contracts.filter(o => o.company === site.company && o.status === '生效中' &&
    o.date <= day && o.expiry >= day && targets.includes(o.destination))
  const choices = [...new Set(contracts.map(o => o.destination))]
  const destination = choices.length === 1 ? choices[0] : ''
  const waste = c.data.wastes.find(w => w.code === site.code)
  const choicesAtSite = new Set(c.data.batches.filter(b => b.company === site.company && b.site === site.name &&
    b.code === site.code && b.evidence?.determined && b.objectClass).map(b => b.objectClass))
  // A suggestion from the site dossier is reviewed twice. Only the branch makes a determination.
  const declared = choicesAtSite.size === 1 ? [...choicesAtSite][0] : !choicesAtSite.size &&
    (waste?.objectClass || (waste?.name === types[2] ? types[2] : ''))
  return { destination, targets, waste, type: [types[1], types[2]].includes(declared) ? declared : '' }
}

export function bookingDay(c) {
  const serverDay = c.asOf?.slice(0,10)
  if (!serverDay || serverDay < c.today) return c.today
  if (c.asOf.slice(11,16) < '10:00') return serverDay
  const day = new Date(serverDay+'T00:00:00Z')
  day.setUTCDate(day.getUTCDate()+1)
  return day.toISOString().slice(0,10)
}

export function demoDeclaration(c, sites, initial, manual) {
  let site = initial || { company:c.actorCompany }
  const day = bookingDay(c)
  const { destination, targets, type, waste } = appointment(c, site, day)
  const basis = (s,w) => [s.name, w?.name, s.code, '按点位档案申请核定'].filter(Boolean).join(' · ')
  const form = demoForm(c, '新增产废申报 · 东莞模拟', [
    ...(sites.length > 1 ? [field('siteId','产废点','select',site.id || '', {
      full:true, options:sites.map(s=>({value:s.id,label:[s.name,s.code].join(' · ')})),
    })] : []),
    field('amount', '申报量（吨）', 'number', '', { min: 0.001, step: 0.001, full:true, placeholder:'请填写本批次申报量' }),
    field('objectClass', '申报分类', 'select', type, { options:[types[1], types[2]] }),
    field('certainty', '属性情况', 'select', '申请核定', { options:['申请核定','属性不清','存在争议','需要鉴别'] }),
    field('declarationBasis', '申报依据或待鉴别原因', 'text', basis(site,waste), { full:true }),
    field('destination', '预约接收单位', 'select', destination, { options:targets, full:true }),
    field('day', '预约日期', 'date', day, { min:c.today }),
    field('period', '到场时段', 'select', '10:00–12:00', { options:periods }),
  ], async ({ day, period, ...v }) => {
    const saved = await c.act('demoDeclare', 'batches', '', {
      ...v, company:site.company, site:site.name, code:site.code, slot:day+' '+period,
    })
    const b = saved.data.batches.find(row => row.demoBatch && !c.data.batches.some(old => old.id === row.id))
    if (b) c.toast(b.id+' 已提交 · 下一步请到环境分局端审核')
  }, '提交申报和预约意向', e => [
    site.company+' · '+(site.name || '请选择产废点'),
    [e.objectClass.value || '请选择分类',site.code,e.certainty.value].filter(Boolean).join(' · '),
    (e.destination.value || '请选择接收单位')+' · '+e.day.value+' '+e.period.value,
    '审批后预约生效。生成模拟联单，按点位带入监测和可匹配的试剂分摊。',
  ], ['objectClass','certainty','declarationBasis','destination','day','period'],
    { label:'改用分步申报', open:() => manual(site.id) })
  if (!form) return
  const e = form.elements
  let chosen = false
  if (e.siteId) e.siteId.onchange = () => {
    const selected = sites.find(s=>s.id===e.siteId.value)
    site = selected || {company:c.actorCompany}
    if (selected && site.scenario !== 'dongguan') return manual(site.id)
    const suggestion = appointment(c,site,e.day.value)
    e.objectClass.value = suggestion.type
    e.declarationBasis.value = basis(site,suggestion.waste)
    e.destination.value = suggestion.destination
    chosen = false
  }
  e.destination.onchange = () => { chosen = true }
  e.day.onchange = () => {
    if (!chosen) e.destination.value = appointment(c, site, e.day.value).destination
  }
}

export function canReview(c,b) {
  return isDemo(c,b) && c.role === '审批员' && b.status === '待定性暂存/核查' && b.resumeStatus === '待审批' &&
    b.certainty === '申请核定' && !!b.demoBooking
}

export function demoReview(c, b, manual) {
  const {destination, slot} = b.demoBooking
  const day = slot.slice(0,10)
  // A dated test fixture, deliberately independent from the contract's expiry.
  const expiry = (Number(day.slice(0,4))+1)+'-12-31'
  demoForm(c, '核定、审批与资质核验 · '+b.id, [
    field('objectClass','监管对象分类','select',b.objectClass,{ options:b.objectClass === types[2] ? [types[2]] : [types[1], types[2]] }),
    field('scope','核准代码','text',b.code),
    field('note','判定与审批依据','text','根据点位及申报资料核定，按液态危险废物路径办理。',{full:true}),
    field('expiry','模拟许可有效期至','date',expiry,{ min:day }),
    field('permitBasis','模拟资质核验依据','text','SIM-PERMIT-'+b.id),
  ], v => c.act('demoReview','batches',b.id,{...v,route:types[1],destination,slot}),
  '核定通过并核验资质', e => [
    b.company+' · '+b.site+' · '+b.amount+' 吨',
    b.declarationBasis,
    e.objectClass.value+' → '+types[1]+' · '+e.scope.value,
    destination+' · '+slot,
    '模拟许可至 '+e.expiry.value+'，仅供本机演练。请核对资料、预约和资质后再通过。',
  ], ['objectClass','scope','note','expiry','permitBasis'], manual)
}

export function canCollect(c,b) {
  return c.demoPc === true && b.canSimulateCollection !== false && ['运维员','驾驶员'].includes(c.role) && b.status === '在途' &&
    !!b.task && !!b.handoverAt && !!b.evidence?.photo &&
    kinds.some(kind => !(b.observations || []).some(o => o.kind === kind))
}

export function collectButton(c,b) {
  return btn('一键模拟采集', async () => {
    const saved = await c.act('demoCollect','batches',b.id)
    const result = saved.data.batches.find(row => row.id === b.id)?.evidence
    c.close()
    c.toast('模拟采集完成 · 五源有效 '+result.validSources+'/5'+(result.meterReady?'':' · 请核查异常读数'))
  },'primary compact')
}
