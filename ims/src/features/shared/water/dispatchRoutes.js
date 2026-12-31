// The same local simulation as DispatchRoute: distance from archived point coordinates, 40 km/h, 10 min per stop.
const expanded = value => ({ 上午:'00:00–12:00', 下午:'12:00–24:00', 全天:'00:00–24:00' }[value] || (value || '').replace('-', '–'))
const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(3,5))
const clock = n => [Math.floor(n/60),n%60].map(v => String(v).padStart(2,'0')).join(':')
const km = (a,b) => 111.195*Math.hypot(a.latitude-b.latitude,
  (a.longitude-b.longitude)*Math.cos(Math.PI*(Number(a.latitude)+Number(b.latitude))/360))
const located = row => !!row?.latitude && !!row.longitude

export function routeEstimate(data, vehicle, stops) {
  const find = name => data.companies?.find(r => r.name === name)
  const depot = find(stops[0].destination)
  let known=located(depot), prev=depot, distance=0, time=minutes(vehicle.availableFrom||'00:00'), start=null
  const end=minutes(vehicle.availableTo||'24:00')
  const order=[]
  for (const r of stops) {
    const site = r.stationId && data.sites?.find(s=>s.id===r.stationId && s.company===r.company)
    const point = located(site) ? site : find(r.company)
    known = known && located(point)
    const leg=located(prev) && located(point) ? km(prev,point) : 0
    const slot=expanded(r.workSlot)
    const from=minutes(slot), to=minutes(slot.slice(6))
    if (slot.length!==11 || !Number.isFinite(from+to) || r.roadBlocked || vehicle.roadBlocked) return
    const travel=Math.ceil(leg*1.5)
    if (start==null) start=Math.max(time, from-travel)
    time=Math.max(time+travel,from)
    if (time>to || time>end) return
    order.push([r.station||r.company||r.id,clock(time)].join(' '))
    distance+=leg
    time+=10
    prev=point
  }
  if (located(prev) && located(depot)) {
    const back=km(prev,depot)
    distance+=back
    time+=Math.ceil(back*1.5)
  }
  if (time>end) return
  const load=stops.reduce((v,r)=>v+Number(r.collected??r.amount),0)/Number(vehicle.capacity)
  const risk=stops.reduce((v,r)=>v+Number((data.alerts||[]).some(a=>
    a.company===r.company && a.status!=='已办结' && a.level==='高风险')),0)
  const cost=distance*2+(time-start)*0.5
  return { order, time:time-start, km:known?Math.round(distance*10)/10:null,
    score:known?Math.round(1000*load-10*cost-150*risk):null,
    load:Math.round(load*100), risk, cost:known?Math.round(cost):null }
}

export function routeChoices(data,v,stops,row) {
  const choices=[]
  const sequence=stops.slice().sort((a,b)=>a.stopIndex-b.stopIndex)
  for(let i=sequence.length;i>=0;i--) {
    const route=routeEstimate(data,v,[...sequence.slice(0,i),row,...sequence.slice(i)])
    if (route) choices.push({...route,insertAt:i+1,plate:v.plate,driver:v.driver})
  }
  return choices
}

export function compareRoutes(mode) {
  return (a,b) => Number(a.km==null)-Number(b.km==null) ||
    (mode==='综合评分' ? b.score-a.score : mode==='用时优先' ? a.time-b.time : a.km-b.km) ||
    a.time-b.time || a.plate.localeCompare(b.plate,'zh-CN')
}

export function routePicker(form,vehicles,allowPlan,record,demoPlate) {
  const choices=vehicles.flatMap(v=>v.routes)
  if (!choices.length) return
  const plate=form.elements.plate
  const panel=document.createElement('div')
  panel.className='field wide dispatch-compare'
  const summary=document.createElement('small')
  summary.textContent='地图模拟 · 40 公里/小时，每站 10 分钟。综合评分参考里程成本、装载率和高风险站数。'
  const mode=document.createElement('select')
  mode.setAttribute('aria-label','方案排序')
  for (const key of ['里程优先','用时优先','综合评分']) mode.add(new Option(key,key))
  const grid=document.createElement('div')
  grid.className='dispatch-routes'
  const position=document.createElement('input')
  position.type='hidden'
  position.name='insertAt'
  const render=()=>{
    choices.sort(compareRoutes(mode.value))
    grid.replaceChildren()
    for (const option of choices) {
      const card=document.createElement('button')
      card.type='button'
      card.dataset.plate=option.plate
      card.dataset.at=option.insertAt
      const header=document.createElement('strong')
      header.textContent=[option.plate, option.driver, option.km==null?'里程待核':option.km+' 公里',
        option.time+' 分钟',option.score!=null?'评分 '+option.score:''].filter(Boolean).join(' · ')
      const stats=document.createElement('small')
      stats.textContent='装载率 '+option.load+'% · 高风险站 '+option.risk+(option.cost==null?'':' · 预计成本 '+option.cost+' 元')
      const body=document.createElement('span')
      body.textContent=option.order.join(' → ')
      card.append(header,body,stats)
      card.onclick=()=>{
        plate.value=option.plate
        plate.dispatchEvent(new Event('change'))
        position.value=option.insertAt
        selected()
      }
      grid.append(card)
    }
    selected()
  }
  function selected() {
    for (const card of grid.children)
      card.setAttribute('aria-pressed',String(card.dataset.plate===plate.value && card.dataset.at===position.value))
  }
  function choose() {
    position.value=choices.find(r=>r.plate===plate.value)?.insertAt||''
    selected()
  }
  panel.append(mode,grid,summary,position)
  plate.parentElement.before(panel)
  render()
  if (choices.length>1) {
    if (![...plate.options].some(o=>!o.value)) plate.add(new Option('请选择',''),0)
    // Only suggest a feasible, unambiguous demo route. A saved plan takes priority.
    const suggested = choices.filter(route => route.plate === demoPlate)
    plate.value = !record.routePlan && suggested.length === 1 ? suggested[0].plate : ''
  }
  const draft=record.routePlan
  const saved=draft?.order?.find(item=>item.manifest===record.id)
  const available=vehicles.find(v=>v.value===draft?.plate)
  if (saved && available?.routes.some(r=>r.insertAt===saved.position && r.driver===draft.driver) &&
      (saved.position===1 && draft.order.length===1 ? !available.tripNo : available.tripNo===draft.tripNo)) {
    plate.value=draft.plate
    position.value=saved.position
    if (form.elements.estimatedVolume && draft.estimatedVolume) {
      form.elements.estimatedVolume.value=draft.estimatedVolume
      form.elements.volumeSource.value=draft.volumeSource
    }
    selected()
  } else choose()
  plate.dispatchEvent(new Event('change'))
  plate.addEventListener('change',choose)
  mode.onchange=render
  if(allowPlan) {
    const plan=document.createElement('button')
    plan.type='button'
    plan.className='btn'
    plan.textContent='保存编排'
    const submit=form.querySelector('[type=submit]')
    plan.onclick=()=>{
      if (!form.reportValidity()) return
      form.dataset.plan='yes'
      form.requestSubmit()
      delete form.dataset.plan
    }
    submit.before(plan)
  }
}

export function fillOptions(data,r) {
  const vehicle=data.vehicles.find(v=>v.plate===r.plate)
  if (!vehicle || vehicle.status!=='在线' || !vehicle.volume || vehicle.expiry<r.workDay) return []
  const stops=data.dossiers.filter(s=>s.tripNo===r.tripNo && s.id!==r.id).sort((a,b)=>a.stopIndex-b.stopIndex)
  if (stops.some(s=>!s.volumeChecked || !s.estimatedVolume || !s.volumeSource || s.shareAllowed===false)) return []
  const available=Math.round(vehicle.volume*1000)-stops.reduce((n,s)=>n+Math.round(s.estimatedVolume*1000),0)
  const load=Math.round(vehicle.capacity*1000)-stops.reduce((n,s)=>n+Math.round((s.collected??s.amount)*1000),0)
  if (available<=0 || load<=0) return []
  const prior=stops.length?routeEstimate(data,vehicle,stops):{km:0,time:0}
  return data.dossiers.flatMap(s=>{
    if (s.kind!=='pickup' || s.status!=='待调度' || s.id===r.id || s.adjustmentType || s.adjustmentBlocked ||
        s.workDay!==r.workDay || s.waterType!==r.waterType || s.destination!==r.destination ||
        s.shareAllowed===false || Math.round(s.amount*1000)>load || s.evidence?.preflight?.length) return []
    const after=routeEstimate(data,vehicle,[...stops,s])
    if (!after || after.km==null || prior?.km==null) return []
    const distance=Math.round((after.km-prior.km)*10)/10
    const time=after.time-prior.time
    return [{value:s.id,remaining:available/1000,distance,time,
      label:[s.id,s.station||s.company,s.amount+' 吨','增程 '+distance+' 公里','增加 '+time+' 分钟','剩余 '+available/1000+' m³'].join(' · ')}]
  }).sort((a,b)=>a.distance-b.distance || a.time-b.time)
}
