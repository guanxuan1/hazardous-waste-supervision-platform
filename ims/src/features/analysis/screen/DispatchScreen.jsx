import { canDispatch } from '../../logistics/domain/stages'
import { businessEnd } from '../../../router/audience'
import { useState, useMemo, useEffect, useLayoutEffect } from 'react'
import { Accounts } from '../../../layouts/dialogs/Accounts'
import { Icon } from '../../../components/icons/Icon'
import { openWaterHub } from '../../shared/water/hub'
import {
  buildModel,
  batchRoutes,
  waterRoute,
  waterTotals,
  amount,
  total,
  modes,
  compact,
  searchRows,
  recordedTrip,
} from './screenData'
import { useModules } from './ModuleMenu'
import { useVehicles } from '../../logistics/domain/useDispatchPlan'
import { CityMap } from './CityMap'
import { useVehiclePreview } from '../components/VehiclePreview'
import { FleetPanel, RiskPanel, Details } from './Panels'
import { TaskQueue, TaskSummary } from './ScenePanels'
import { dispatchViews } from '../../../router/navigation'
import { useDispatchScene, taskList } from './useDispatchScene'
import { TaskStrip, filterTasks } from './TaskStrip'
import { useScreenOperations, InlineOperation } from './ScreenOperations'
import { BatchPanel } from './LogisticsPanel'
import { ForecastWork, ForecastFilters, ForecastStrip, useForecastRows } from './ForecastWork'
import { bookings, gallery, screenEntry, taskRows, workload, viewForArea } from './dispatchContext'
import './screen.css'
import './screen-logistics.css'
import './screen-work.css'
import './command.css'

import { DispatchHeader } from './DispatchHeader'
import { DispatchKpis, CockpitSummary } from './DispatchKpis'
import { CockpitLeft, CockpitRight, StageStrip, MapDrawers, MonitoringSummary } from './CockpitPanels'
import { TaskCenter } from './TaskCenter'
import { PlanningCenter } from './PlanningCenter'
import './dispatch-workspaces.css'

export function DispatchScreen({ snapshot, current, entry, renderNavigation, inert, showNavigation }) {
  const [initial] = useState(() => screenEntry(snapshot, current, entry))
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  const scene = useDispatchScene(initial, snapshot.today.slice(0, 7))
  const { state, field, update, focused, reset, resetCount, clearDetail, back: close, finish } = scene
  const {
    view,
    mode,
    pure,
    tour,
    query,
    zone,
    month,
    layers,
    loadTab,
    fleet,
    risk,
    ids,
    list,
    selection,
    replay,
  } = state
  const planning = view === 'campus'
  const monitoring = view === 'monitor'
  const center = view === 'center'
  const dashboard = !focused
  const legacy = !dashboard && !center && !planning && !monitoring
  const space = dashboard ? 'dashboard' : legacy ? 'center' : view
  const [drawer, setDrawer] = useState('')
  const forecasting = view === 'forecast' || view === 'weekly'
  const weekly = view === 'weekly'
  const setTour = field('tour'),
    setPure = field('pure'),
    setLayers = field('layers')
  const showFleet = field('fleet'),
    setMode = field('mode'),
    setSelection = field('selection')
  const seek = field('replay')
  const setQuery = field('query'),
    setRisk = field('risk'),
    setMonth = field('month')
  const [accountOpen, showAccount] = useState(false)
  const jobs = useMemo(() => taskRows(snapshot, zone), [snapshot, zone])
  const taskFilter = useMemo(() => filterTasks(jobs, list), [jobs, list])
  const actions = useScreenOperations(
    snapshot,
    current,
    () => setTour(false),
    (action, key, id, fields) => {
      if ((center || planning) && key === 'batches') {
        openTasks({ id: id || fields?.ids?.[0] })
      } else if (!monitoring && !center) scene.saved()
    },
  )
  const { c } = actions
  const forecastRows = useForecastRows(c, zone, state.points, forecasting)
  const layout = useModules(current)
  const { modules } = layout
  const working = selection || actions.view
  const showLeft = !pure && (!dashboard || modules.fleet || modules.water)
  const showRight = !pure && (!dashboard || working || modules.risk || modules.forecast)
  const model = useMemo(() => buildModel(snapshot, zone), [snapshot, zone])
  const totals = waterTotals(model.tickets, month)
  const selected = useMemo(() => model.queue.filter((r) => ids === null || ids.includes(r.id)), [model, ids])
  const row = selection?.work === 'batch' ? snapshot.data.batches.find((b) => b.id === selection.id) : null
  const vehicles = useVehicles(row?.status === '待派车' && canDispatch(c, row) ? row.id : '', snapshot.version)
  const options = useMemo(() => batchRoutes(row, snapshot, vehicles?.data), [row, snapshot, vehicles?.data])
  const routeMetric = selection?.metric || (row?.status === '待派车' ? options?.available?.trip?.metric || row.routeMetric || 'km' : undefined)
  function changeView(area, stage = '') {
    scene.enter(viewForArea(area), { list: taskList(area, stage) })
  }
  function allowSwitch() {
    if (actions.pending || actions.view?.editing) {
      c.toast(actions.pending ? '正在提交，请稍候' : '请先提交或取消右侧表单')
      return false
    }
    if (actions.view) actions.close()
    setDrawer('')
    return true
  }
  function openTasks(taskCenter = {}, nextZone = zone) {
    scene.enter('center', { taskCenter, zone: nextZone })
  }
  function openWater(kind, id, group) {
    setTour(false)
    setDrawer('')
    openWaterHub(kind, id, group)
  }
  function openRisk(issue) {
    scene.enter(
      'monitor',
      {
        mode: 'risk',
        selection: issue ? { id: issue.id, name: issue.company, tab: '预警' } : null,
      },
      center,
    )
  }
  function setZone(zone) {
    clearDetail()
    setDrawer('')
    update({
      zone,
      ids: null,
      highlight: '',
      query: '',
      tour: false,
      list: taskList(list.area),
      points: { metric: '', search: '', filter: '' },
    })
  }
  function switchSpace(next) {
    if (!allowSwitch()) return
    if (next === space && !legacy) {
      if (dashboard && selection) close()
      else setPure(false)
      return
    }
    if (next === 'dashboard') finish()
    else if (next === 'center' && scene.parentView === 'center') close()
    else if (next === 'center') openTasks()
    else if (next === 'monitor') openRisk()
    else
      startPlan(
        center && model.queue.some((b) => b.id === state.taskCenter?.id) ? [state.taskCenter.id] : null,
      )
  }
  function pickView(next) {
    if (!allowSwitch()) return
    if (next !== view || (next === 'tasks' && dashboard))
      scene.enter(next, next === 'campus' ? { ids: null } : {})
    else setPure(false)
    if (matchMedia('(max-width:875px),(max-height:590px)').matches)
      requestAnimationFrame(() =>
        scene.root.current?.querySelector('.ds-board')?.scrollIntoView({ block: 'center' }),
      )
  }
  const appointments = snapshot.data.batches.filter(
    (b) => b.status === '已批准' && (!zone || zone === b.zone),
  )
  const company = model.byName.get(selection?.name)
  const historyTrip = useMemo(
    () =>
      recordedTrip(
        snapshot,
        row && ['已签收', '已处置'].includes(row.status) ? row.id : selection?.historyId,
      ),
    [snapshot, selection?.historyId, row],
  )
  const task =
    row && ['已签收', '已处置'].includes(row.status)
      ? historyTrip
      : model.trucks.find((t) => t.plate === (row?.plate || selection?.plate))
  const active = selection?.id
  useLayoutEffect(() => {
    if (!active && !selection?.siteId) return
    // Synchronize the inner lists without moving the entire screen on mobile.
    for (const item of scene.root.current.querySelectorAll(
      '.ds-left .ds-row[aria-pressed=true], .ds-board [data-selected=true], .ds-board [aria-pressed=true].ds-forecast-row, .ds-lane-items [aria-pressed=true]',
    )) {
      const pane = item.closest('.ds-scroll, .ds-jobs, .ds-mini-table, .ds-lane-items')
      if (!pane) continue
      const { top, bottom } = pane.getBoundingClientRect()
      const box = item.getBoundingClientRect()
      if (box.top < top || box.bottom > bottom)
        pane.scrollTop += box.top - top - (pane.clientHeight - box.height) / 2
    }
  }, [active, selection?.siteId])
  const waterLines = (
    mode === 'water'
      ? [...totals.waiting, ...totals.gaps]
      : !focused && mode === 'overview'
        ? model.waiting
        : []
  )
    .map(waterRoute)
    .filter(Boolean)
    .map((t) => ({ ...t, vehicle: model.fleet.find((v) => v.plate === t.plate) }))
  const [preview, vehicleCard] = useVehiclePreview(
    [...model.trucks, ...waterLines, ...(historyTrip ? [historyTrip] : [])],
    model.issues,
    replay,
  )
  // Thematic layers can still be consulted without replacing the active business queue.
  const scoped = legacy && (['dispatch', 'overview'].includes(mode) || (forecasting && mode === 'forecast'))
  const mapJobs = row ? [row] : forecasting ? [] : taskFilter.rows
  const companies = new Set(
    forecasting && !row
      ? forecastRows.rows.map((r) => r.company)
      : mapJobs.flatMap((b) => [b.company, b.destination]),
  )
  const matches = searchRows(scoped ? model.rows.filter((r) => companies.has(r.name)) : model.rows, query)
  const mapModel = scoped
    ? { ...model, trucks: model.trucks.filter((t) => mapJobs.some((b) => b.plate && b.plate === t.plate)) }
    : model
  function pickMatch(r) {
    const q = query.trim().toLowerCase()
    const exact = (...xs) => xs.some((x) => x && x.toLowerCase() === q)
    const issue = r.alarms.find((a) => exact(a.id))
    const ticket = r.docs.find((t) => exact(t.id, t.manifestNo, t.reference)) || r.transferring.find((t) => exact(t.plate))
    const device = r.hardware.find((d) => exact(d.id, d.name))
    const b = r.batch.find((b) => exact(b.id, b.receipt, b.manifest))
    if (b && (!scoped || mapJobs.some((item) => item.id === b.id))) return openBatch(b)
    const t = r.trips.find((t) => exact(t.plate))
    if (t && (!scoped || mapJobs.some((item) => item.plate === t.plate))) return openTrip(t)
    if (issue) {
      changeMode('risk')
      return focus(r.name, '预警', issue.id)
    }
    if (ticket) {
      if (ticket.kind === 'pickup') {
        changeMode('water')
        setMonth((ticket.collectDay || ticket.day || snapshot.today).slice(0, 7))
      }
      return focus(r.name, '废水', ticket.id)
    }
    if (device) {
      changeMode('device')
      return focus(r.name, '设备', device.id)
    }
    focus(r.name)
  }
  function startPlan(picks = ids) {
    scene.enter('campus', { ids: picks, metric: 0 }, true)
  }
  function changeIds(next) {
    clearDetail()
    update({ tour: false, highlight: '', ids: next })
  }
  function openBatch(item) {
    const b = snapshot.data.batches.find((b) => b.id === item.id)
    if (!b) return
    setDrawer('')
    const waiting = b.status === '待派车'
    scene.remember()
    const changes =
      center || monitoring
        ? {
            view: b.status === '已批准' ? 'booking' : 'routes',
            list: taskList(b.status === '已批准' ? bookings : gallery),
          }
        : {}
    if (view === 'tasks' && !taskFilter.rows.some((r) => r.id === b.id)) {
      if (b.status === '已批准') changes.view = 'booking'
      changes.list = taskList(b.status === '已批准' ? bookings : list.area)
    }
    scene.inspect(
      {
        work: 'batch',
        name: model.byName.has(b.company) ? b.company : b.destination,
        id: b.id,
        plate: b.plate,
        tab: '批次',
      },
      {
        ...changes,
        mode: waiting ? 'dispatch' : 'overview',
        layers: { ...layers, sites: true, centers: true, cars: true, planned: true },
      },
    )
  }
  function openSite(id, week = false) {
    const site = snapshot.forecast.rows.find((r) => r.siteId === id)
    const next = week ? 'weekly' : 'forecast'
    const changes = {
      selection: site ? { work: 'forecast', weekly: week, name: site.company, siteId: id } : null,
    }
    setDrawer('')
    if (view !== next) scene.enter(next, site ? changes : {})
    else {
      clearDetail()
      update({ ...changes, query: '', pure: false, mode: 'forecast' })
    }
  }
  function changeMode(next) {
    if (next !== mode) setDrawer('')
    if (selection && !selection.work) clearDetail()
    update({ tour: false, mode: next, query: '' })
  }
  function focus(name, tab = '概况', id = '', plate = '') {
    if (scoped && forecasting) {
      const site = forecastRows.rows.find((r) => r.company === name)
      if (site) return openSite(site.id, weekly)
    }
    if (scoped && !forecasting) {
      const batch = mapJobs.find((r) => r.company === name || r.destination === name)
      if (batch) return openBatch(batch)
    }
    setDrawer('')
    scene.inspect({ name, tab, id, plate }, { layers: { ...layers, sites: true, centers: true } })
  }
  function openTrip(trip) {
    openBatch(scoped ? mapJobs.find((b) => b.plate === trip.plate) || trip : trip)
  }
  const review = openBatch
  useEffect(() => {
    if (!tour) return
    const timer = setInterval(() => {
      setDrawer('')
      const next = modes[(modes.findIndex(([key]) => key === mode) + 1) % modes.length][0]
      setMode(next)
      setQuery('')
    }, 12000)
    return () => clearInterval(timer)
  }, [tour, mode])
  useEffect(() => {
    function press(e) {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !e.target.closest?.('#rail') &&
        !accountOpen &&
        !inert &&
        !document.querySelector('dialog[open]')
      ) {
        if (actions.pending) return
        if (drawer) setDrawer('')
        else if (actions.view) actions.close()
        else if (pure) setPure(false)
        else if (selection || focused) close()
        else setTour(false)
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })
  useEffect(() => {
    if (selection?.name && window.matchMedia('(max-width:875px),(max-height:590px)').matches) {
      document.querySelector('.ds-screen .ds-right .ds-details')?.scrollIntoView({ block: 'nearest' })
    }
  }, [selection])
  const stats = legacy
    ? workload(jobs, current.role, list.area)
    : [
        [
          'Building2',
          ['产废企业端', '处置企业端'].includes(businessEnd(current)) ? '关联单位' : '监管单位',
          model.rows.length,
          '家',
          'overview',
          'aqua',
          model.rows.filter((c) => !c.center).length +
            ' 产废 · ' +
            model.rows.filter((c) => c.center).length +
            ' 处置',
        ],
        [
          'ClipboardList',
          '待派任务',
          model.queue.length,
          '批',
          'dispatch',
          'gold',
          amount(total(model.queue, 'amount')) + ' 吨待收运',
        ],
        [
          'Truck',
          '执行车辆',
          model.trucks.length,
          '辆',
          'trucks',
          'blue',
          model.trucks.filter((t) => t.status === '在途').length +
            ' 辆在途 · ' +
            model.trucks.filter((t) => t.status === '已派车').length +
            ' 辆已派车',
        ],
        [
          'ShieldAlert',
          '未办预警',
          model.issues.length,
          '单',
          'risk',
          'red',
          model.issues.filter((a) => a.level === '高风险').length + ' 单高风险',
        ],
        [
          'Droplets',
          '废水待接收',
          model.waiting.length,
          '单',
          'water',
          'cyan',
          amount(total(model.waiting, 'collected')) + ' 吨转移中',
        ],
        [
          'Activity',
          '在线设备',
          model.hardware.filter((r) => r.status === '在线').length,
          '台',
          'device',
          'aqua',
          model.hardware.filter((r) => r.status !== '在线').length + ' 台离线',
        ],
      ]
  const panel = {
    c,
    jobs,
    view,
    pickView,
    taskFilter,
    list,
    weekly,
    forecastRows,
    siteId: selection?.siteId,
    setList: (next) => {
      if (selection) clearDetail()
      update({ list: next })
    },
    setPoints: (points) => {
      clearDetail()
      update({ points })
    },
    vehicleFilter: state.vehicleFilter,
    setVehicleFilter: field('vehicleFilter'),
    appointments,
    selected,
    setIds: changeIds,
    startPlan,
    openBatch,
    openSite,
    changeView,
    pause: () => setTour(false),
    options,
    routeMetric,
    previewRoute: (metric) => {
      setLayers((s) => ({ ...s, planned: true }))
      setSelection((s) => ({ ...s, metric }))
    },
    preview,
    hideModule: () => setDrawer(''),
    openWater,
    model,
    mode,
    review,
    historyTrip,
    loadTab,
    setLoadTab: field('loadTab'),
    focus,
    openTrip,
    active,
    changeMode,
    month,
    setMonth,
    totals,
    fleet,
    showFleet: (tab) => {
      setTour(false)
      showFleet(tab)
      clearDetail()
    },
    risk,
    setRisk,
  }
  const common = {
    snapshot,
    current,
    model,
    jobs,
    scene,
    actions,
    setZone,
    openTasks,
    openRisk,
    startPlan,
    openBatch,
    preview,
  }
  const kpis = stats.map(([icon, label, value, unit, key, color, note, area]) => ({
    icon,
    label,
    value,
    unit,
    color,
    note,
    onClick() {
      if (area) return changeView(area, key)
      if (key === 'dispatch') return openTasks({ stage: '待派车' })
      if (key === 'trucks') return openTasks({ stage: '运输中' })
      if (key === 'risk') return openRisk()
      if (monitoring) scene.enter('monitor', { mode: key })
      changeMode(key)
      setPure(false)
      if (key === 'overview') setLayers((s) => ({ ...s, sites: true, centers: true }))
      if (key === 'water') setMonth(snapshot.today.slice(0, 7))
      if (key === 'water' || key === 'device') setDrawer(key)
    },
  }))
  const navigationView = monitoring ? 'tasks' : center ? 'routes' : view
  const locked = actions.view?.editing || actions.pending
  return (
    <>
      {renderNavigation(navigationView, pickView)}
      {accountOpen && <Accounts close={() => showAccount(false)} />}
      <main
        ref={scene.root}
        data-view={view}
        data-space={space}
        data-business={legacy ? 'true' : undefined}
        inert={inert}
        aria-label="收运调度大屏"
        className={'ds-screen' + (pure ? ' is-pure' : '') + (working || legacy ? ' is-focused' : '')}
        data-inert-scroll=""
        onClickCapture={actions.guard}
        onChangeCapture={locked ? actions.guard : undefined}
        onKeyDownCapture={(e) => {
          if (locked && e.key === 'Enter') actions.guard(e)
        }}
      >
        {vehicleCard}
        {actions.notice && (
          <div role="status" className="ds-notification">
            {actions.notice}
          </div>
        )}
        <DispatchHeader
          {...{ scene, current, showNavigation, space, switchSpace, pickView, layout, model, setZone }}
          title={model.city ? '东莞市危废与废水调度大屏' : '危废与废水调度大屏'}
          pending={actions.pending}
          missing={initial.missing}
          legacyTitle={legacy ? dispatchViews[view] : ''}
          onAccount={() => {
            setTour(false)
            showAccount(true)
          }}
        />
        {center ? (
          <TaskCenter {...common} />
        ) : planning ? (
          <PlanningCenter {...common} />
        ) : (
          <>
            {!pure && !forecasting && !selection?.work && (
              dashboard ? <CockpitSummary items={kpis} model={model} current={current} openWater={openWater} /> : <DispatchKpis items={kpis} />
            )}
            <div className="ds-main">
              {showLeft && (
                <aside
                  className="ds-left"
                  aria-label={legacy ? dispatchViews[view] : monitoring ? '监管工单' : '任务与运力'}
                >
                  {dashboard ? (
                    <CockpitLeft {...{ scene, model, jobs, modules, openTasks }} />
                  ) : monitoring ? (
                    <RiskPanel {...panel} hideModule={finish} />
                  ) : forecasting ? (
                    <ForecastFilters {...panel} />
                  ) : view === 'tasks' ? (
                    <FleetPanel {...panel} hideModule={finish} />
                  ) : (
                    <TaskQueue {...panel} />
                  )}
                </aside>
              )}
              <section className="ds-center">
                <div className="ds-tools">
                  <select aria-label="选择园区" value={zone} onChange={(e) => setZone(e.target.value)}>
                    <option value="">{model.city ? '东莞全市' : '全部园区'}</option>
                    {model.zones.map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </select>
                  <div className="ds-search">
                    <Icon name="Search" size={16} />
                    <input
                      value={query}
                      type="search"
                      aria-label="搜索地图"
                      placeholder="企业、镇街、车牌、单号"
                      onChange={(e) => {
                        setTour(false)
                        if (selection) clearDetail()
                        setQuery(e.target.value)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && matches.length) pickMatch(matches[0])
                        if (e.key === 'Escape' && query) {
                          e.stopPropagation()
                          setQuery('')
                        }
                      }}
                    />
                    {query.trim() && (
                      <div className="ds-hits">
                        {matches.length ? (
                          matches.map((r) => (
                            <button key={r.id} onClick={() => pickMatch(r)}>
                              {compact(r.name)}
                              <small>{r.town}</small>
                            </button>
                          ))
                        ) : (
                          <p>没有匹配记录</p>
                        )}
                      </div>
                    )}
                  </div>

                  {dashboard && (
                    <div className="dw-map-info">
                      图层 <b>{modes.find(([key]) => key === mode)?.[1]}</b>
                      <span>
                        企业 <b>{matches.length}</b>
                      </span>
                      <span>
                        车辆{' '}
                        <b>
                          {layers.cars && ['overview', 'dispatch'].includes(mode)
                            ? model.trucks.filter(
                                (t) => t.path.length && (!query || matches.some((r) => r.trips.includes(t))),
                              ).length
                            : 0}
                        </b>
                      </span>
                      <span>
                        点位 <b>{layers.sites ? matches.filter((r) => !r.center && r.xy).length : 0}</b>
                      </span>
                    </div>
                  )}
                  {view === 'routes' && (
                    <button className="ds-btn ds-try" onClick={() => startPlan()}>
                      智能调度
                    </button>
                  )}
                  <button
                    className="ds-btn dw-reset"
                    aria-label="重置地图筛选"
                    onClick={() => {
                      setDrawer('')
                      reset()
                    }}
                    title="清除筛选并恢复综合态势"
                  >
                    <Icon name="RefreshCw" size={14} />
                    <span>重置</span>
                  </button>
                </div>
                <div className="dw-map-host">
                  <CityMap
                    resetCount={resetCount}
                    camera={scene.camera}
                    restoreCamera={state.camera}
                    route={['dispatch', 'overview'].includes(mode) ? options?.[routeMetric]?.route : null}
                    {...panel}
                    model={mapModel}
                    historyTrip={['dispatch', 'overview'].includes(mode) ? historyTrip : null}
                    jobs={scoped ? mapJobs : jobs}
                    rows={matches}
                    layers={layers}
                    setLayers={setLayers}
                    selection={row ? { ...selection, plate: row.plate } : selection}
                    company={company}
                    replay={replay}
                    waterLines={waterLines}
                    close={close}
                    query={query}
                    zone={zone}
                  />

                  {(dashboard || monitoring) && <MapDrawers {...{ panel, drawer, setDrawer }} />}
                </div>
                <nav className="ds-modes" aria-label="地图专题">
                  {modes.map(([id, label, icon]) => (
                    <button key={id} aria-pressed={mode === id} onClick={() => changeMode(id)}>
                      <Icon name={icon} size={16} />
                      {label}
                    </button>
                  ))}
                </nav>

                {!pure &&
                  (dashboard ? (
                    <StageStrip jobs={jobs} openTasks={openTasks} />
                  ) : monitoring ? null : forecasting ? (
                    <ForecastStrip key={view} {...panel} />
                  ) : (
                    <TaskStrip key={list.area} {...panel} />
                  ))}
              </section>
              {showRight && (
                <aside
                  className="ds-right"
                  aria-label={working ? '业务详情' : monitoring ? '监管详情' : '收运分析与预警'}
                >
                  {actions.view ? (
                    <InlineOperation actions={actions} />
                  ) : selection?.work === 'batch' ? (
                    <BatchPanel
                      vehicles={vehicles}
                      {...panel}
                      key={row?.id}
                      row={row}
                      task={task}
                      replay={replay}
                      seek={seek}
                      close={close}
                    />
                  ) : forecasting && (!selection || selection.work === 'forecast') ? (
                    <ForecastWork {...panel} close={close} />
                  ) : selection ? (
                    <Details
                      {...panel}
                      selection={selection}
                      company={company}
                      task={task}
                      replay={replay}
                      seek={seek}
                      close={close}
                    />
                  ) : monitoring ? (
                    <MonitoringSummary {...{ model, openTasks, focus }} />
                  ) : legacy ? (
                    <TaskSummary {...panel} />
                  ) : (
                    <CockpitRight {...{ scene, model, jobs, modules, openTasks, openRisk }} />
                  )}
                </aside>
              )}
            </div>
          </>
        )}
      </main>
    </>
  )
}
