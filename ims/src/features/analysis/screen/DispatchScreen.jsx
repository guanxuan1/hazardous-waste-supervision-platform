import { useState, useMemo, useEffect, useRef } from 'react'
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
import { TaskStrip } from './TaskStrip'
import { useScreenOperations, InlineOperation } from './ScreenOperations'
import { BatchPanel, PlanPanel } from './LogisticsPanel'
import { ForecastWork } from './ForecastWork'
import './screen.css'
import './screen-logistics.css'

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
function ScreenHeader({ children, current, today, tour, setTour, pure, setPure, onAccount }) {
  const { loading, error, updated, load } = useWorkspace()
  const [full, setFull] = useState(false)
  const [notice, warn] = useState('')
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
    document.title = '东莞市危废与废水调度大屏'
    return () => {
      clearInterval(timer)
      document.title = old
      document.removeEventListener('visibilitychange', refresh)
      document.removeEventListener('fullscreenchange', sync)
    }
  }, [load])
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
        <img alt="" src="/assets/logo.svg" />
        <div>
          <h1>东莞市危废与废水调度大屏</h1>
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
        <button
          onClick={onAccount}
          title={current.account ? current.name + ' · ' + current.role : '登录'}
          aria-label={current.account ? '个人中心' : '登录'}
        >
          <Icon name="UserRound" size={16} />
          <span>{current.account ? '账号' : '登录'}</span>
        </button>
        <button
          onClick={() => setTour(!tour)}
          aria-pressed={tour}
          title="每 12 秒轮换专题"
          aria-label={tour ? '暂停轮播' : '自动轮播'}
        >
          <Icon name={tour ? 'Pause' : 'Play'} size={16} />
          <span>{tour ? '暂停' : '轮播'}</span>
        </button>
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

export function DispatchScreen({ snapshot, current }) {
  const [accountOpen, showAccount] = useState(false)
  const [resetCount, resetMap] = useState(0)
  const [zone, region] = useState('')
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('overview')
  const [fleet, showFleet] = useState(current.role === '企业经办人' ? '待预约' : '执行中')
  const [ids, setIds] = useState(null)
  const [view, changeView] = useState('')
  const [highlight, setHighlight] = useState('')
  const [loadTab, setLoadTab] = useState('液位')
  const [risk, setRisk] = useState('全部')
  const [selection, setSelection] = useState(null)
  const [metric, choose] = useState(0)
  const [month, setMonth] = useState(snapshot.today.slice(0, 7))
  const [tour, setTour] = useState(false)
  const [pure, setPure] = useState(false)
  const actions = useScreenOperations(snapshot, current, () => setTour(false))
  const { c } = actions
  const layout = useModules(current)
  const { modules, hideModule } = layout
  const showLeft = !pure && (modules.fleet || modules.water)
  const showRight = !pure && (modules.risk || modules.forecast)
  const [replay, seek] = useState(null)
  const [layers, setLayers] = useState({
    sites: true,
    centers: true,
    risk: true,
    cars: true,
    water: true,
    labels: false,
    planned: true,
    routes: true,
  })
  const model = useMemo(() => buildModel(snapshot, zone), [snapshot, zone])
  const totals = waterTotals(model.tickets, month)
  const selected = useMemo(() => model.queue.filter((r) => ids === null || ids.includes(r.id)), [model, ids])
  const { output, planError, retry } = usePlan(mode === 'dispatch', selected, snapshot.version)
  const plan = output?.plans[metric]
  const row = selection?.work === 'batch' ? snapshot.data.batches.find((b) => b.id === selection.id) : null
  const canSchedule = c.can('调度员')
  const options = useMemo(
    () => (canSchedule ? batchRoutes(row, snapshot) : null),
    [row, snapshot, canSchedule],
  )
  const planning = mode === 'dispatch' && fleet === '待派车' && !selection && !pure
  const working = selection || actions.view || planning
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
  const draft = mode === 'dispatch' && plan?.feasible ? plan.groups.map((g) => asRoute(g, model)) : []
  const waterLines = (
    mode === 'water' ? [...totals.waiting, ...totals.gaps] : mode === 'overview' ? model.waiting : []
  )
    .map(waterRoute)
    .filter(Boolean)
    .map((t) => ({ ...t, vehicle: model.fleet.find((v) => v.plate === t.plate) }))
  const [preview, vehicleCard] = useVehiclePreview(
    [...model.trucks, ...waterLines, ...(historyTrip ? [historyTrip] : [])],
    model.issues,
    replay,
  )
  const matches = searchRows(model.rows, query)
  function pickMatch(r) {
    const q = query.trim().toLowerCase()
    const exact = (...xs) => xs.some((x) => x && x.toLowerCase() === q)
    const issue = r.alarms.find((a) => exact(a.id))
    const ticket = r.docs.find((t) => exact(t.id, t.reference)) || r.transferring.find((t) => exact(t.plate))
    const device = r.hardware.find((d) => exact(d.id, d.name))
    const b = r.batch.find((b) => exact(b.id, b.receipt, b.manifest))
    if (b) return openBatch(b)
    const t = r.trips.find((t) => exact(t.plate))
    if (t) return openTrip(t)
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
  function close() {
    setSelection(null)
    seek(null)
  }
  function startPlan(picks = null) {
    changeMode('dispatch')
    setIds(picks)
    setPure(false)
    if (!modules.fleet) layout.update(['fleet'], true)
  }
  function changeIds(next) {
    setTour(false)
    close()
    setHighlight('')
    setIds(next)
  }
  function openBatch(item) {
    const b = snapshot.data.batches.find((b) => b.id === item.id)
    if (!b) return
    if (b.status === '待派车') {
      setMode('dispatch')
      showFleet('待派车')
    } else {
      setMode('overview')
      if (b.status === '已批准') showFleet('待预约')
      else if (['在途', '已派车'].includes(b.status)) showFleet('执行中')
    }
    setTour(false)
    setQuery('')
    setPure(false)
    setHighlight('')
    seek(null)
    setLayers((s) => ({ ...s, sites: true, centers: true, cars: true }))
    setSelection({
      work: 'batch',
      name: model.byName.has(b.company) ? b.company : b.destination,
      id: b.id,
      plate: b.plate,
      tab: '批次',
    })
  }
  function openSite(id) {
    const site = snapshot.forecast.rows.find((r) => r.siteId === id)
    setTour(false)
    seek(null)
    setMode('forecast')
    setQuery('')
    setLoadTab('周预测')
    setSelection({ work: 'forecast', name: site?.company, siteId: site?.siteId })
  }
  function changeMode(next) {
    setTour(false)
    close()
    setQuery('')
    setMode(next)
    setHighlight('')
    setRisk('全部')
    showFleet(next === 'dispatch' ? '待派车' : current.role === '企业经办人' ? '待预约' : '执行中')
    setLayers((s) => ({ ...s, sites: true, centers: true, risk: true, cars: true, water: true }))
  }
  function focus(name, tab = '概况', id = '', plate = '') {
    setTour(false)
    setQuery('')
    seek(null)
    setLayers((s) => ({ ...s, sites: true, centers: true }))
    setSelection({ name, tab, id, plate })
  }
  function openTrip(t) {
    openBatch(t)
  }
  function review(b) {
    openBatch(b)
  }
  function reset() {
    resetMap((n) => n + 1)
    setIds(null)
    changeView('')
    setLoadTab('液位')
    choose(0)
    region('')
    changeMode('overview')
    setLayers((s) => ({ ...s, labels: false, planned: true, routes: true }))
    setMonth(snapshot.today.slice(0, 7))
  }
  useEffect(() => {
    if (!tour) return
    const timer = setInterval(() => {
      const next = modes[(modes.findIndex(([key]) => key === mode) + 1) % modes.length][0]
      setMode(next)
      showFleet(next === 'dispatch' ? '待派车' : '执行中')
      close()
      setRisk('全部')
      setQuery('')
    }, 12000)
    return () => clearInterval(timer)
  }, [tour, mode])
  useEffect(() => {
    function press(e) {
      if (e.key === 'Escape' && !accountOpen) {
        if (actions.view) {
          if (!actions.pending) actions.close()
        } else if (selection) close()
        else if (planning) changeMode('overview')
        else if (pure) setPure(false)
        else setTour(false)
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [selection, pure, actions.view, actions.pending, planning, accountOpen])
  useEffect(() => {
    if (working && window.matchMedia('(max-width:875px),(max-height:590px)').matches) {
      document.querySelector('.ds-screen .ds-right .ds-details')?.scrollIntoView({ block: 'nearest' })
    }
  }, [selection, planning])
  const stats = [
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
        ' 辆待收运',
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
    routeMetric: selection?.metric,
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
    setLoadTab,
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
      setTour(false)
      showFleet(tab)
      close()
    },
    risk,
    setRisk,
  }
  const hasData =
    snapshot.data.companies.some((c) => c.scenario === 'dongguan') || model.rows.some((c) => c.xy)
  return (
    <>
      {accountOpen && <Accounts close={() => showAccount(false)} />}
      <main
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
            close()
            setPure(value)
          }}
        >
          {hasData && (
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
        {!hasData ? (
          <div className="ds-missing">
            当前账号没有可用的东莞点位。请用东莞测试入口启动，或切换到有权限的账号。
            <a href="#cockpit">返回驾驶舱</a>
          </div>
        ) : (
          <>
            {!pure && (
              <nav className="ds-kpis" aria-label="调度指标">
                {stats.map(([icon, label, n, unit, key, color, note]) => (
                  <button
                    key={key}
                    className={color}
                    onClick={() => {
                      if (key === 'trucks') {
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
                <aside className="ds-left" aria-label="调度与转移">
                  {modules.fleet && <FleetPanel {...panel} />}
                  {modules.water && <WaterPanel {...panel} />}
                </aside>
              )}
              <section className="ds-center">
                <div className="ds-tools">
                  <select
                    aria-label="选择园区"
                    value={zone}
                    onChange={(e) => {
                      region(e.target.value)
                      setIds(null)
                      setHighlight('')
                      changeView('')
                      close()
                      setQuery('')
                      setTour(false)
                    }}
                  >
                    <option value="">东莞全市</option>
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
                        close()
                        setQuery(e.target.value)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && matches.length) pickMatch(matches[0])
                        if (e.key === 'Escape') setQuery('')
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
                  <button
                    className="ds-btn ds-try"
                    onClick={() => startPlan()}
                    title="园区调度沙盘 · 预演派车"
                  >
                    <Icon name="Route" size={15} />
                    预演派车
                  </button>
                  <button className="ds-btn" onClick={reset} title="恢复全市综合态势">
                    <Icon name="RefreshCw" size={14} />
                    重置
                  </button>
                </div>
                <CityMap
                  resetCount={resetCount}
                  route={options?.[selection?.metric]?.route}
                  {...panel}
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
                {!pure && modules.fleet && (
                  <TaskStrip key={zone + resetCount} {...panel} zone={zone} snapshot={snapshot} view={view} />
                )}
              </section>
              {(showRight || working) && (
                <aside className="ds-right" aria-label={working ? '业务详情' : '风险与负荷'}>
                  {!pure && modules.risk && <RiskPanel {...panel} />}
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
                  ) : selection?.work === 'forecast' ? (
                    <ForecastWork {...panel} zone={zone} siteId={selection.siteId} close={close} />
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
                    <PlanPanel {...panel} close={() => changeMode('overview')} />
                  ) : (
                    !pure && modules.forecast && <ForecastPanel {...panel} />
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
