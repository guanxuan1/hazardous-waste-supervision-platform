import { useMemo, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { CityMap } from '../analysis/screen/CityMap'
import { buildModel, compact, modes, dispatchPaths, waterMap } from '../analysis/screen/screenData'
import { openWaterHub } from '../shared/water/hub'
import { useWorkspace } from '../supervision/stores/workspace'
import { defaultView, dispatchSpaces, dispatchStages, mapLayers } from './waterDispatchScenes'
import '../analysis/screen/screen.css'
import '../analysis/screen/command.css'
import './water-dispatch.css'

function StageFilters({options, source, selected, choose}) {
  const counts=options.map(([label,match])=>[label,source.filter(match).length])
  const extra=counts.slice(5)
  const inExtra=extra.some(([label])=>label===selected)
  const choices=items=>items.map(([label,count])=><option key={label} value={label}>{label} · {count} 单</option>)
  return <div className="d1-stages" role="group" aria-label="收运进度">
    {counts.slice(0,5).map(([label,count])=>
      <button key={label} aria-pressed={label===selected} onClick={()=>choose(label)}>{label}<strong>{count}</strong>单</button>
    )}
    {!!extra.length && <select className="d1-extra" aria-label="更多收运进度" value={inExtra?selected:''}
      data-active={inExtra} onChange={e=>choose(e.target.value)}>
      <option disabled value="">更多进度</option>
      {choices(extra)}
    </select>}
    <label className="d1-stage-picker">收运进度
      <select value={selected} onChange={e=>choose(e.target.value)}>{choices(counts)}</select>
    </label>
  </div>
}

export function WaterDispatch({snapshot,current,inert=false}) {
  const camera=useRef(null)
  const spaces=dispatchSpaces(current)
  const [space,enter]=useState('dashboard')
  const [views,remember]=useState({})
  const view=views[space] ?? defaultView(space)
  const {mode,zone,query,company,stage,layers,loadTab,hidden}=view
  const change=patch=>remember(saved=>({...saved,[space]:{...view,...patch}}))
  const switchSpace=next=>{
    if (space===next) return
    change({camera:{position:camera.current}})
    enter(next)
  }
  const [resetCount,reset]=useState(0)
  const sync=useWorkspace(s=>s.load)
  const busy=useWorkspace(s=>s.pending || s.loading)
  const base=useMemo(()=>buildModel(snapshot,zone),[snapshot,zone])
  const alerts=new Set(base.issues.map(alert=>alert.source))
  const stageOptions=dispatchStages(space,base.tickets,alerts)
  const active=stageOptions.find(([label])=>label===stage) ?? stageOptions[0]
  const term=query.trim().toLowerCase()
  const source=base.tickets.filter(r=>(!company || r.company===company || r.destination===company)
    && [r.id,r.company,r.destination,r.tripNo,r.plate,r.waterType,r.station,r.manifestNo,r.receiveId,r.receipt].join(' ').toLowerCase().includes(term))
  const rows=source.filter(active[1]).sort((a,b)=>
    Number(!!b.cancelReasons)-Number(!!a.cancelReasons) || Number(!!a.legacyPickup)-Number(!!b.legacyPickup) ||
    Number(b.status==='待调度')-Number(a.status==='待调度') || String(b.workDay || b.day || '').localeCompare(a.workDay || a.day || '') ||
    String(a.tripNo||a.id).localeCompare(b.tripNo||b.id) || (a.stopIndex??1)-(b.stopIndex??1))
  const model=waterMap(base,rows)
  const group=new Set(rows.flatMap(r=>[r.company,r.destination]))
  const visible=model.rows.filter(r=>group.has(r.name)||r.name===company||(!company&&(!term || r.search.includes(term))))
  const paths=dispatchPaths(base.tickets,rows)
  const selected=model.byName.get(company)
  const clear=()=>{change({...defaultView(space),camera:null});reset(n=>n+1)}
  const focus=(name,tab,id)=>id ? openWaterHub('pickup',id):change({company:name===company?'':name,hidden:false})
  const monitor=!spaces.some(([key])=>key==='planning')
  const panelAction=hidden?'展开任务面板':'收起任务面板'
  return <section className="ds-screen d1-dispatch" data-scene={space} inert={inert}>
    <header>
      <h1>{monitor?'调度监控':'调度大屏'}</h1>
      <nav className="d1-spaces" aria-label="收运工作区">
        {spaces.map(([key,label])=><button key={key} aria-current={space===key?'page':undefined}
          onClick={()=>switchSpace(key)}>{label}</button>)}
      </nav>
      {snapshot.demoJurisdiction || monitor
        ? <span>{snapshot.demoJurisdiction || current.zone || '本辖区'}</span>
        : <select value={zone} aria-label="所属辖区" onChange={e=>change({zone:e.target.value,company:''})}>
            <option value="">全部辖区</option>{model.zones.map(z=><option key={z}>{z}</option>)}
          </select>}
      <input aria-label="搜索收运任务" type="search" value={query} onChange={e=>change({query:e.target.value})} placeholder="联单、车次、企业或车牌"/>
      <button onClick={clear}>重置</button>
      <button onClick={()=>openWaterHub('manifest')}>收水联单</button>
      <button onClick={()=>change({hidden:!hidden})} aria-label={panelAction} title={panelAction}
        aria-expanded={!hidden} aria-controls="dispatch-tasks">
        <Icon name={hidden?'PanelLeftOpen':'PanelLeftClose'} size={16}/>
      </button>
      <button onClick={sync} disabled={busy} aria-label="刷新收运任务"><Icon name="RefreshCw" size={16}/></button>
    </header>
    <StageFilters options={stageOptions} source={source} selected={active[0]}
      choose={label=>change({stage:label,hidden:false})}/>
    <div className={'d1-map-grid'+(hidden?' map-only':'')}>
      <aside id="dispatch-tasks" aria-label="收运任务" hidden={hidden}>
        <div><strong>{company?compact(company):active[0]}</strong>
          {company?<button onClick={()=>change({company:''})}>全部站点</button>:<span>{rows.length} 单</span>}</div>
        <div className="d1-stop-list" key={space+stage+company}>
          {!rows.length&&<p role="status">没有匹配的联单</p>}
          {rows.map(r=><button key={r.id} onClick={()=>openWaterHub('pickup',r.id)}>
            <span>{r.id}<em>{r.cancelReasons?'待核实取消':r.departurePending?'待离站':r.toFactoryAt&&!r.factoryAt?'驶往处置中心':r.tripReady===false && r.status==='转移中'?'待同车收齐':r.pickupStage && r.status==='待转移'?r.pickupStage:r.status}</em></span>
            <strong>{compact(r.company)} · {r.waterType}</strong>
            <span>{r.workDay || r.day} {r.workSlot || r.slot}<b>{r.collected==null?'申请':'实测'} {r.collected??r.amount??'—'} 吨</b></span>
            <small>{[r.legacyPickup && r.mine?'历史补录':'',r.tripNo,r.stopIndex?'第 '+r.stopIndex+' 站':'',r.plate||compact(r.destination)].filter(Boolean).join(' · ')}</small>
            {r.scheduledArrival && <small>预计到站 {r.scheduledArrival} · 模拟</small>}
            {r.routePlan && <small>已编排 · {r.routePlan.plate} · 待下发</small>}
            {space==='monitor' && alerts.has(r.id) && <small>存在未办结预警</small>}
            {space==='monitor' && r.handoverReview==='待中心办结' && <small>交接异议 · 待中心办结</small>}
            {(r.mine || r.canDispatch) && <em>{r.taskLabel || '确认派车'} →</em>}
          </button>)}
        </div>
      </aside>
      <div className="d1-map">
        <CityMap camera={camera} restoreCamera={view.camera} model={model} mode={mode} jobs={[]} month={snapshot.today.slice(0,7)} risk="全部"
          rows={visible} layers={layers} setLayers={value=>change({layers:value})} selection={selected} company={selected}
          focus={focus} preview={r=>({title:[r.plate,r.company,r.target,r.id].filter(Boolean).join(' · ')})} openTrip={r=>openWaterHub('pickup',r.id)} waterLines={paths} query={query} zone={zone}
          loadTab={model.rows.some(r=>r.week!=null)?loadTab:'液位'} setLoadTab={value=>change({loadTab:value})} resetCount={space+resetCount} />
        <nav aria-label="地图专题">{modes.map(([key,label,icon])=><button key={key} aria-pressed={mode===key}
          onClick={()=>change({mode:key,layers:{...layers,...mapLayers(key)}})}>
          <Icon name={icon} size={15}/>{label}</button>)}</nav>
      </div>
    </div>
    <footer>业务日 {snapshot.today}　点位与路线为模拟数据</footer>
  </section>
}
