import { useState, useEffect, useRef } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { useWorkspace } from '../../supervision/stores/workspace'
import { ModuleMenu } from './ModuleMenu'
import { businessEnd } from '../../../router/audience'

const spaces = [
  ['dashboard', '调度驾驶舱', '看'],
  ['center', '收运任务中心', '办'],
  ['campus', '智能调度中心', '调'],
  ['monitor', '收运监管中心', '管'],
]

function Clock() {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const tick = setInterval(() => set(new Date()), 1000)
    return () => clearInterval(tick)
  }, [])
  return <time className="ds-clock">{now.toLocaleTimeString('zh-CN', { hour12: false })}</time>
}

export function DispatchHeader({
  title,
  showNavigation,
  missing,
  current,
  onAccount,
  space,
  switchSpace,
  pickView,
  pending,
  scene,
  layout,
  model,
  setZone,
  legacyTitle,
}) {
  const { state, field, finish, back } = scene
  const { pure, selection, tour, zone } = state
  const dashboard = space === 'dashboard'
  const personal = businessEnd(current) === '产废企业端'
  const views = personal ? [
    ['booking', '收运预约', '约'],
    ['handover', '现场交接', '交'],
  ] : businessEnd(current) === '环境分局端' ? spaces.filter(([id]) => id !== 'campus') : spaces
  const exit = personal ? ['#workbench', '返回工作台'] : ['#cockpit', '返回综合驾驶舱']
  const mapTools = dashboard || legacyTitle || space === 'monitor'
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
            title="全部调度业务"
            onClick={showNavigation}
          >
            <Icon name="Menu" size={16} />
          </button>
        )}
        <h1 title={title}>收运调度</h1>
      </div>
      <nav className="dw-spaces" aria-label="收运工作区">
        {views.map(([id, label, verb]) => (
          <button
            key={id}
            aria-current={(personal ? state.view : space) === id ? 'page' : undefined}
            onClick={() => personal ? pickView(id) : switchSpace(id)}
            disabled={pending}
          >
            {label}
            <small>{verb}</small>
          </button>
        ))}
      </nav>
      {legacyTitle && <strong className="dw-legacy-title">{legacyTitle}</strong>}
      <span className="dw-day" title="点位与轨迹均为模拟">
        {model.today} · {current.account ? current.role : '访客只读'} · 模拟
      </span>
      {space === 'campus' && (
        <>
          <select value={zone} aria-label="选择园区" onChange={(e) => setZone(e.target.value)}>
            <option value="">{model.city ? '东莞全市' : '全部园区'}</option>
            {model.zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
          <span className="dw-version">快照 v{model.version}</span>
        </>
      )}
      <Clock />
      <div className="ds-sync">
        <i className={error ? 'red' : ''} />
        <span>{error ? '同步失败' : loading ? '正在同步' : '已同步'}</span>
        <button
          disabled={loading}
          onClick={() => load()}
          aria-label="刷新数据"
          title={updated + ' 更新 · 每 30 秒同步'}
        >
          <Icon name="RefreshCw" size={14} />
        </button>
      </div>
      <div className="ds-ops">
        {full && (
          <button onClick={onAccount} aria-label={current.account ? '个人中心' : '登录'}>
            <Icon name="UserRound" size={16} />
          </button>
        )}
        {!dashboard && !personal && (
          <button
            className="dw-back"
            onClick={space === 'campus' ? back : finish}
            disabled={pending}
            aria-label={space === 'campus' ? '返回上一级' : '返回总览'}
            title={space === 'campus' ? '返回上一级' : '返回总览'}
          >
            <Icon name="ArrowRight" size={15} />
            <span>返回</span>
          </button>
        )}
        {dashboard && (
          <>
            <button
              onClick={() => {
                if (selection) scene.clearDetail()
                if (tour) field('tour')(false)
                else scene.update({ tour: true, mode: 'overview', query: '' })
              }}
              aria-pressed={tour}
              title="每 12 秒轮换专题"
              aria-label={tour ? '暂停轮播' : '自动轮播'}
            >
              <Icon name={tour ? 'Pause' : 'Play'} size={15} />
            </button>
            <ModuleMenu {...layout} selection={selection} close={back} pure={pure} setPure={field('pure')} />
          </>
        )}
        {mapTools && (
          <button
            onClick={() => {
              if (dashboard && selection) scene.clearDetail()
              field('pure')(!pure)
            }}
            aria-pressed={pure}
            title={pure ? '显示面板' : '只看地图'}
            aria-label={pure ? '显示面板' : '只看地图'}
          >
            <Icon name={pure ? 'PanelLeftOpen' : 'PanelLeftClose'} size={15} />
          </button>
        )}
        <button onClick={toggle} className="ds-full" aria-label={full ? '退出全屏' : '全屏显示'}>
          <Icon name="Maximize" size={15} />
          <span>{full ? '退出全屏' : '全屏'}</span>
        </button>
        <a href={exit[0]} aria-label={exit[1]} title={exit[1]}>
          <Icon name="X" size={16} />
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
