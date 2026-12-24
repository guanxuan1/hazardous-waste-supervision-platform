import { useLayoutEffect, useRef, useState } from 'react'
import { board, driverSteps, feedback, taskAreas } from './dispatchContext'

export function taskList(area, stage = '') {
  const node = area === feedback && driverSteps.includes(stage)
  return { area, stage: node ? '' : stage, node: node ? stage : '', query: '', driver: '' }
}

function initialScene(entry, month) {
  return {
    view: entry.view,
    boardOpen: !!entry.boardOpen,
    taskCenter: {},
    todoTab: '全部',
    todoOrder: '按优先级',
    period: 14,
    indicators: entry.indicators,
    mode: entry.mode,
    fleet: entry.fleet,
    ids: entry.ids,
    selection: entry.selection,
    list: taskList(entry.area, entry.stage),
    vehicleFilter: { query: '', status: '' },
    points: { metric: entry.selection?.metric || '', search: '', filter: '' },
    loadTab: entry.mode === 'forecast' ? '周预测' : '液位',
    zone: '',
    query: '',
    highlight: '',
    risk: '全部',
    metric: 0,
    month,
    tour: false,
    pure: false,
    replay: null,
    layers: {
      sites: true,
      centers: true,
      risk: true,
      cars: true,
      water: true,
      labels: false,
      week: false,
      alarmCounts: false,
      planned: true,
      routes: true,
      flows: true,
    },
  }
}

// Keep only display state and record identifiers. Returning always resolves records
// against the latest authorized snapshot, including after a successful submission.
export function useDispatchScene(entry, month) {
  const [state, setState] = useState(() => initialScene(entry, month))
  const root = useRef(null)
  const camera = useRef(null)
  const restore = useRef(null)
  const overview = useRef(null)
  const parent = useRef(null)
  const detail = useRef(null)
  const [resetCount, resetMap] = useState(0)
  const focused = state.view !== 'tasks' || state.boardOpen || state.selection?.work === 'batch'

  function update(changes) {
    setState((prev) => ({ ...prev, ...changes }))
  }
  function field(name) {
    return (value) =>
      setState((prev) => {
        const next = typeof value === 'function' ? value(prev[name]) : value
        return prev[name] === next ? prev : { ...prev, [name]: next }
      })
  }
  const scrollAreas = '.ds-scroll,.ds-jobs,.ds-lane-items,.ds-mini-table,.ds-lanes,[data-scene-scroll]'
  function capture() {
    const scroll = [root.current, ...root.current.querySelectorAll(scrollAreas)].map((el) => [
      el.scrollLeft,
      el.scrollTop,
    ])
    return { state, scroll, camera: camera.current }
  }
  function resume(frame) {
    restore.current = frame
    setState({ ...frame.state, camera: { position: frame.camera } })
  }
  useLayoutEffect(() => {
    if (!restore.current) return
    const { scroll } = restore.current
    restore.current = null
    const els = [root.current, ...root.current.querySelectorAll(scrollAreas)]
    scroll.forEach(([left, top], i) => els[i]?.scrollTo({ left, top, behavior: 'instant' }))
  }, [state.camera])

  function reset() {
    overview.current = parent.current = detail.current = null
    resetMap((n) => n + 1)
    setState(
      initialScene(
        {
          view: 'tasks',
          area: board,
          mode: 'overview',
          fleet: '执行中',
          ids: null,
          indicators: false,
          selection: null,
        },
        month,
      ),
    )
  }
  function finish() {
    if (!overview.current) return reset()
    resume(overview.current)
    overview.current = parent.current = detail.current = null
  }
  function saved() {
    // A role landing on its own queue may have no previous monitoring view.
    if (!overview.current && (detail.current || parent.current)) back()
    else finish()
  }
  function back() {
    if (detail.current) {
      resume(detail.current)
      if (detail.current.state.view === 'tasks' && !detail.current.state.boardOpen) overview.current = null
      detail.current = null
    } else if (parent.current) {
      resume(parent.current)
      detail.current = parent.current.detail
      parent.current = null
    } else if (state.selection?.work === 'batch' || (state.selection && !state.selection.work)) {
      clearDetail()
    } else finish()
  }
  function clearDetail() {
    detail.current = null
    update({ selection: null, replay: null })
  }
  function remember() {
    if (!focused) overview.current = capture()
  }
  function inspect(selection, changes) {
    if (!detail.current) detail.current = capture()
    update({ ...changes, selection, query: '', pure: false, tour: false, replay: null })
  }
  function enter(view, changes = {}, nested = false) {
    remember()
    parent.current =
      nested && state.view !== view && focused ? { ...capture(), detail: detail.current } : null
    detail.current = null
    const forecast = view === 'forecast' || view === 'weekly'
    if (forecast && ['forecast', 'weekly'].includes(state.view)) {
      const site = state.selection?.work === 'forecast' ? state.selection : null
      update({
        view,
        pure: false,
        selection: site && { ...site, weekly: view === 'weekly' },
        replay: null,
        ...changes,
      })
      return
    }
    const routes = view === 'campus' || view === 'routes'
    resetMap((n) => n + 1)
    update({
      view,
      boardOpen: view === 'tasks',
      camera: null,
      mode: forecast ? 'forecast' : routes ? 'dispatch' : 'overview',
      list: taskList(taskAreas[view] || board),
      fleet: routes ? '待派车' : view === 'booking' ? '待预约' : '执行中',
      loadTab: forecast ? '周预测' : state.loadTab,
      points: { metric: '', search: '', filter: '' },
      layers: { ...state.layers, sites: true, centers: true, cars: true, routes: true, planned: true },
      indicators: true,
      selection: null,
      highlight: '',
      query: '',
      risk: '全部',
      pure: false,
      tour: false,
      replay: null,
      ...changes,
    })
  }
  return {
    state,
    parentView: parent.current?.state.view,
    root,
    field,
    update,
    enter,
    focused,
    remember,
    inspect,
    clearDetail,
    back,
    finish,
    saved,
    reset,
    resetCount,
    camera,
  }
}
