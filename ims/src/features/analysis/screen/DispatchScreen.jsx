import { useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react'
import { Accounts } from '../../../layouts/dialogs/Accounts'
import { Icon } from '../../../components/icons/Icon'
import { useWorkspace } from '../../supervision/stores/workspace'
import { requestPlan } from '../../logistics/domain/requestPlan'
import {
  buildModel,
  batchRoutes,
  asRoute,
  waterRoute,
  waterTotals,
  amount,
  total,
  modes,
  compact,
  searchRows,
  recordedTrip,
} from './screenData'
import { ModuleMenu, useModules } from './ModuleMenu'
import { CityMap } from './CityMap'
import { useVehiclePreview } from '../components/VehiclePreview'
import { FleetPanel, WaterPanel, RiskPanel, ForecastPanel, Details } from './Panels'
import { TaskQueue, TaskSummary, PlanStrip } from './ScenePanels'
import { dispatchViews } from '../../../router/navigation'
import { useDispatchScene, taskList } from './useDispatchScene'
import { TaskStrip, filterTasks } from './TaskStrip'
import { useScreenOperations, InlineOperation } from './ScreenOperations'
import { BatchPanel, PlanPanel } from './LogisticsPanel'
import { ForecastWork, ForecastFilters, ForecastStrip, useForecastRows } from './ForecastWork'
import { bookings, screenEntry, taskRows, workload, viewForArea } from './dispatchContext'
import './screen.css'
import './screen-logistics.css'
import './screen-work.css'
import './command.css'

function Clock() {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const tick = setInterval(() => set(new Date()), 1000)
    return () => clearInterval(tick)
  }, [])
  return <time className="ds-clock">{now.toLocaleTimeString('zh-CN', { hour12: false })}</time>
}
function usePlan(enabled, selected, version) {
  const [result, setResult] = useState(null)
  const [attempt, retry] = useState(0)
  const ids = enabled
    ? selected
        .map((b) => b.id)
        .sort()
        .join(',')
    : ''
  useEffect(() => {
    if (!ids) return
    const ctrl = new AbortController()
    requestPlan(ids, ctrl.signal)
      .then((output) => {
        if (ctrl.signal.aborted) return
        if (output.version !== version) throw Error('业务数据有更新，请刷新大屏')
        setResult({ ids, version, attempt, output })
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setResult({ ids, version, attempt, error: e.message || '预演加载失败' })
      })
    return () => ctrl.abort()
  }, [ids, version, attempt])
  const valid = result?.version === version && result.ids === ids && result.attempt === attempt
  return {
    output: valid ? result.output : null,
    planError: valid ? result.error : null,
    retry: () => retry((a) => a + 1),
  }
}
function ScreenHeader({
  showNavigation,
  title,
  indicators,
  onIndicators,
  business,
  finish,
  currentView,
  missing,
  children,
  current,
  today,
  tour,
  setTour,
  pure,
  setPure,
  onAccount,
}) {
  const { loading, error, updated, load } = useWorkspace()
  const [full, setFull] = useState(false)
  const [notice, warn] = useState(missing ? '未找到记录或没有查看权限，已显示当前可见任务。' : '')
  const host = useRef(null)
  useEffect(() => {
    const root = host.current.closest('.ds-screen')
    const sync = () => setFull(document.fullscreenElement === root)
    document.addEventListener('fullscreenchange', sync)
    function refresh() {
      if (!document.hidden && !useWorkspace.getState().loading) void load()
    }
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    const old = document.title
    document.title = title
    return () => {
      clearInterval(timer)
      document.title = old
      document.removeEventListener('visibilitychange', refresh)
      document.removeEventListener('fullscreenchange', sync)
    }
  }, [load, title])
  async function toggle() {
    try {
      warn('')
      if (document.fullscreenElement) await document.exitFullscreen()
      else await host.current.closest('.ds-screen').requestFullscreen()
    } catch {
      warn('浏览器未允许全屏，请按 F11')
    }
  }
  return (
    <header className="ds-header" ref={host}>
      <div className="ds-title">
        {!full && (
          <button
            className="ds-nav-toggle"
            aria-label="展开收运调度导航"
            title="展开收运调度导航"
            onClick={showNavigation}
          >
            <Icon name="Menu" size={18} />
          </button>
        )}
        {full && <img alt="" src="/assets/logo.svg" />}
        <div>
          <h1>
            {title}
            {business && <span className="ds-view-title">{currentView}</span>}
          </h1>
          <p>
            业务日 {today} ·{' '}
            {current.account
              ? [compact(current.company), current.role].filter(Boolean).join(' · ')
              : '访客样本 · 只读'}{' '}
            · 模拟点位与轨迹
          </p>
        </div>
      </div>
      <div className="ds-sync">
        <i className={error ? 'red' : ''} />
        {error ? '同步失败 · 保留上次数据' : loading ? '正在同步' : updated + ' 已同步'}
        <button
          disabled={loading}
          onClick={() => load()}
          aria-label="刷新数据"
          title="每 30 秒同步，点击立即刷新"
        >
          <Icon name="RefreshCw" size={15} />
        </button>
      </div>
      <Clock />
      <div className="ds-ops">
        {business ? (
          <button
            className="ds-finish"
            onClick={finish}
            aria-label="返回总览"
            title="返回总览，恢复地图和筛选"
          >
            <Icon name="ArrowRight" size={16} />
            返回总览
          </button>
        ) : (
          <button
            aria-label={indicators ? '切换综合指标' : '切换收运指标'}
            onClick={onIndicators}
            title={indicators ? '切换综合指标' : '切换收运指标'}
          >
            <Icon name={indicators ? 'Gauge' : 'ClipboardList'} size={16} />
            <span>{indicators ? '综合指标' : '收运指标'}</span>
          </button>
        )}
        {full && (
          <button
            onClick={onAccount}
            title={current.account ? current.name + ' · ' + current.role : '登录'}
            aria-label={current.account ? '个人中心' : '登录'}
          >
            <Icon name="UserRound" size={16} />
            <span>{current.account ? '账号' : '登录'}</span>
          </button>
        )}
        {!business && (
          <button
            onClick={() => setTour(!tour)}
            aria-pressed={tour}
            title="每 12 秒轮换专题"
            aria-label={tour ? '暂停轮播' : '自动轮播'}
          >
            <Icon name={tour ? 'Pause' : 'Play'} size={16} />
            <span>{tour ? '暂停' : '轮播'}</span>
          </button>
        )}
        {children}
        <button
          onClick={() => setPure(!pure)}
          aria-pressed={pure}
          aria-label={pure ? '显示面板' : '只看地图'}
        >
          <Icon name={pure ? 'PanelLeftOpen' : 'PanelLeftClose'} size={16} />
          <span>{pure ? '面板' : '纯图'}</span>
        </button>
        <button onClick={toggle} className="ds-full" aria-label={full ? '退出全屏' : '全屏显示'}>
          <Icon name="Maximize" size={17} />
          <span>{full ? '退出全屏' : '全屏'}</span>
        </button>
        <a href="#cockpit" aria-label="返回综合驾驶舱" title="返回综合驾驶舱">
          <Icon name="X" size={18} />
        </a>
      </div>
      {(notice || error) && (
        <div className="ds-notice" role="status">
          {notice || error}{' '}
          <button onClick={() => (notice ? warn('') : load())}>{notice ? '知道了' : '重试'}</button>
        </div>
      )}
    </header>
  )
}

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
    indicators,
    query,
    zone,
    month,
    layers,
    loadTab,
    fleet,
    risk,
    highlight,
    ids,
    list,
    metric,
    selection,
    replay,
  } = state
  const planning = view === 'campus'
  const forecasting = view === 'forecast' || view === 'weekly'
  const weekly = view === 'weekly'
  const setTour = field('tour'),
    setPure = field('pure'),
    setLayers = field('layers')
  const showFleet = field('fleet'),
    setMode = field('mode'),
    setSelection = field('selection')
  const setHighlight = field('highlight'),
    choose = field('metric'),
    seek = field('replay')
  const setQuery = field('query'),
    setRisk = field('risk'),
    setMonth = field('month')
  const [accountOpen, showAccount] = useState(false)
  const jobs = useMemo(() => taskRows(snapshot, zone), [snapshot, zone])
  const taskFilter = useMemo(() => filterTasks(jobs, list), [jobs, list])
  const actions = useScreenOperations(snapshot, current, () => setTour(false), scene.saved)
  const { c } = actions
  const forecastRows = useForecastRows(c, zone, state.points, forecasting)
  const layout = useModules(current)
  const { modules, hideModule } = layout
  const showLeft = !pure && (focused || modules.fleet || modules.water)
  const showRight = !pure && (focused || modules.risk || modules.forecast)
  const working = focused || selection || actions.view
  const model = useMemo(() => buildModel(snapshot, zone), [snapshot, zone])
  const totals = waterTotals(model.tickets, month)
  const selected = useMemo(() => model.queue.filter((r) => ids === null || ids.includes(r.id)), [model, ids])
  const previewPlan = planning || (!focused && mode === 'dispatch' && !selection)
  const { output, planError, retry } = usePlan(previewPlan, selected, snapshot.version)
  useEffect(() => {
    if (output) {
      const feasible = output.plans.findIndex((plan) => plan.feasible)
      if (feasible >= 0) choose((i) => (output.plans[i]?.feasible ? i : feasible))
    }
  }, [output])
  const plan = output?.plans[metric]
  const row = selection?.work === 'batch' ? snapshot.data.batches.find((b) => b.id === selection.id) : null
  const options = useMemo(() => batchRoutes(row, snapshot), [row, snapshot])
  const routeMetric = selection?.metric || (row?.status === '待派车' ? row.routeMetric || 'km' : undefined)
  function changeView(area, stage = '') {
    scene.enter(viewForArea(area), { list: taskList(area, stage) })
  }
  function pickView(next) {
    if (actions.view?.editing) {
      c.toast(actions.pending ? '正在提交，请稍候' : '请先提交或取消右侧表单')
      return
    }
    if (actions.view) actions.close()
    if (next === 'tasks' && view === 'tasks' && !focused) {
      setPure(false)
      setTour(false)
    } else if (next !== view || next === 'tasks') scene.enter(next)
    else setPure(false)
    if (next !== 'tasks' && matchMedia('(max-width:875px),(max-height:590px)').matches) {
      requestAnimationFrame(() =>
        document.querySelector('.ds-screen .ds-board')?.scrollIntoView({ block: 'center' }),
      )
    }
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
  const draft = plan?.feasible ? plan.groups.map((g) => asRoute(g, model)) : []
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
  const scoped = focused && (['dispatch', 'overview'].includes(mode) || (forecasting && mode === 'forecast'))
  const mapJobs = row ? [row] : planning ? selected : forecasting ? [] : taskFilter.rows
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
    const ticket = r.docs.find((t) => exact(t.id, t.reference)) || r.transferring.find((t) => exact(t.plate))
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
    if (planning) {
      clearDetail()
      update({ mode: 'dispatch', pure: false, ids: picks, highlight: '' })
      return
    }
    scene.enter('campus', { ids: picks }, true)
  }
  function changeIds(next) {
    clearDetail()
    update({ tour: false, highlight: '', ids: next })
  }
  function openBatch(item) {
    const b = snapshot.data.batches.find((b) => b.id === item.id)
    if (!b) return
    const waiting = b.status === '待派车'
    scene.remember()
    const changes = {}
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
    if (view !== next) scene.enter(next, site ? changes : {})
    else {
      clearDetail()
      update({ ...changes, query: '', pure: false, mode: 'forecast' })
    }
  }
  function changeMode(next) {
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
    scene.inspect({ name, tab, id, plate }, { layers: { ...layers, sites: true, centers: true } })
  }
  function openTrip(trip) {
    openBatch(scoped ? mapJobs.find((b) => b.plate === trip.plate) || trip : trip)
  }
  const review = openBatch
  useEffect(() => {
    if (!tour) return
    const timer = setInterval(() => {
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
        if (actions.view) {
          if (!actions.pending) actions.close()
        } else if (pure) setPure(false)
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
  const stats = indicators
    ? workload(jobs, current.role, list.area)
    : [
        [
          'Building2',
          ['企业经办人', '驾驶员', '处置员'].includes(current.role) ? '关联单位' : '监管单位',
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
    setHighlight,
    highlight,
    options,
    routeMetric,
    previewRoute: (metric) => {
      setLayers((s) => ({ ...s, planned: true }))
      setSelection((s) => ({ ...s, metric }))
    },
    output,
    retry,
    preview,
    hideModule,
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
    plan,
    metric,
    choose: (i) => {
      setHighlight('')
      choose(i)
      setTour(false)
    },
    planError,
    draft,
    fleet,
    showFleet: (tab) => {
      if (!modules.fleet) layout.update(['fleet'], true)
      setTour(false)
      showFleet(tab)
      clearDetail()
    },
    risk,
    setRisk,
  }
  return (
    <>
      {renderNavigation(view, pickView)}
      {accountOpen && <Accounts close={() => showAccount(false)} />}
      <main
        ref={scene.root}
        data-view={view}
        data-business={focused ? 'true' : undefined}
        inert={inert}
        aria-label="收运调度大屏"
        className={'ds-screen' + (pure ? ' is-pure' : '') + (working ? ' is-focused' : '')}
        data-inert-scroll=""
        onClickCapture={actions.guard}
        onChangeCapture={actions.view?.editing ? actions.guard : undefined}
        onKeyDownCapture={(e) => {
          if (actions.view?.editing && e.key === 'Enter') actions.guard(e)
        }}
      >
        {vehicleCard}
        {actions.notice && (
          <div role="status" className="ds-notification">
            {actions.notice}
          </div>
        )}
        <ScreenHeader
          showNavigation={showNavigation}
          title={model.city ? '东莞市危废与废水调度大屏' : '危废与废水调度大屏'}
          missing={initial.missing}
          indicators={indicators}
          business={focused}
          currentView={view === 'tasks' && row ? row.id : dispatchViews[view]}
          finish={finish}
          onIndicators={() => {
            update({ indicators: !indicators })
            setPure(false)
            setTour(false)
          }}
          onAccount={() => {
            setTour(false)
            showAccount(true)
          }}
          current={current}
          today={snapshot.today}
          tour={tour}
          setTour={(v) => {
            if (v) {
              reset()
              setTour(true)
            } else setTour(false)
          }}
          pure={pure}
          setPure={(value) => {
            if (!focused && selection) clearDetail()
            setPure(value)
          }}
        >
          {!focused && (
            <ModuleMenu
              {...layout}
              mode={mode}
              selection={selection}
              close={close}
              pure={pure}
              setPure={setPure}
            />
          )}
        </ScreenHeader>
        {!pure && !planning && !forecasting && !selection?.work && (
          <nav className="ds-kpis" aria-label="调度指标">
            {stats.map(([icon, label, n, unit, key, color, note, area]) => (
              <button
                key={key}
                className={color}
                title={label + ' · ' + note}
                onClick={() => {
                  if (area) {
                    changeView(area, key)
                  } else if (key === 'dispatch') {
                    startPlan()
                  } else if (key === 'trucks') {
                    changeMode('dispatch')
                    showFleet('执行中')
                  } else if (key === 'device') {
                    changeMode('device')
                  } else {
                    changeMode(key)
                    if (key === 'water') setMonth(snapshot.today.slice(0, 7))
                  }
                }}
              >
                <span className="ds-stat-icon">
                  <Icon name={icon} size={21} />
                </span>
                <span className="ds-stat-body">
                  <span>{label}</span>
                  <strong>
                    {n}
                    <small>{unit}</small>
                  </strong>
                  <em>{note}</em>
                </span>
              </button>
            ))}
          </nav>
        )}
        <div className="ds-main">
          {showLeft && (
            <aside className="ds-left" aria-label={focused ? dispatchViews[view] : '调度与转移'}>
              {forecasting ? (
                <ForecastFilters {...panel} />
              ) : planning ? (
                <FleetPanel {...panel} />
              ) : focused ? (
                <TaskQueue {...panel} />
              ) : (
                <>
                  {modules.fleet && <FleetPanel {...panel} />}
                  {modules.water && <WaterPanel {...panel} />}
                </>
              )}
            </aside>
          )}
          <section className="ds-center">
            <div className="ds-tools">
              <strong className="dc-map-title">
                <Icon name="Navigation" size={16} />
                调度地图
              </strong>
              <select
                aria-label="选择园区"
                value={zone}
                onChange={(e) => {
                  clearDetail()
                  update({
                    zone: e.target.value,
                    ids: null,
                    highlight: '',
                    query: '',
                    tour: false,
                    list: taskList(list.area),
                    points: { metric: '', search: '', filter: '' },
                  })
                }}
              >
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
              {(view === 'tasks' || view === 'routes') && (
                <button className="ds-btn ds-try" onClick={() => startPlan()} title="园区调度沙盘 · 预演派车">
                  <Icon name="Route" size={15} />
                  园区沙盘
                </button>
              )}
              <button className="ds-btn" onClick={reset} title="清除筛选并恢复全市综合态势">
                <Icon name="RefreshCw" size={14} />
                重置
              </button>
            </div>
            <CityMap
              resetCount={resetCount}
              camera={scene.camera}
              restoreCamera={state.camera}
              previewPlan={previewPlan}
              route={['dispatch', 'overview'].includes(mode) ? options?.[routeMetric]?.route : null}
              {...panel}
              model={mapModel}
              historyTrip={['dispatch', 'overview'].includes(mode) ? historyTrip : null}
              jobs={scoped ? mapJobs : jobs}
              draft={mode === 'dispatch' ? draft : []}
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
            <nav className="ds-modes" aria-label="地图专题">
              {modes.map(([id, label, icon]) => (
                <button key={id} aria-pressed={mode === id} onClick={() => changeMode(id)}>
                  <Icon name={icon} size={16} />
                  {label}
                </button>
              ))}
            </nav>
            {!pure &&
              (planning ? (
                <PlanStrip {...panel} />
              ) : forecasting ? (
                <ForecastStrip key={view} {...panel} />
              ) : (
                <TaskStrip key={list.area} {...panel} />
              ))}
          </section>
          {!pure && (showRight || working) && (
            <aside className="ds-right" aria-label={working ? '业务详情' : '风险与负荷'}>
              {!working && !pure && modules.forecast && <ForecastPanel {...panel} />}
              {!working && modules.risk && <RiskPanel {...panel} />}
              {actions.view ? (
                <InlineOperation actions={actions} />
              ) : selection?.work === 'batch' ? (
                <BatchPanel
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
              ) : planning ? (
                <PlanPanel {...panel} close={close} />
              ) : focused ? (
                <TaskSummary {...panel} />
              ) : null}
            </aside>
          )}
        </div>
      </main>
    </>
  )
}
