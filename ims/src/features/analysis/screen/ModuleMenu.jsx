import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import './modules.css'

const groups = [
  { label: '左栏', keys: ['fleet', 'water'] },
  { label: '右栏', keys: ['risk', 'forecast'] },
]
const allKeys = groups.flatMap((group) => group.keys)

function readLayout(key) {
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(key))
  } catch {
    // A blocked storage area or a malformed preference must not prevent opening the map.
  }
  return Object.fromEntries(allKeys.map((id) => [id, saved?.[id] !== false]))
}

export function useModules(current) {
  const key = 'ims.dispatch.modules.v1.' + (current.account ? current.id + '.' + current.role : 'guest')
  const [modules, setModules] = useState(() => readLayout(key))
  const trigger = useRef(null)
  function update(keys, visible) {
    const next = { ...modules }
    for (const id of keys) next[id] = visible
    setModules(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // The controls remain usable during this visit without persistent storage.
    }
  }
  function hideModule(id) {
    update([id], false)
    trigger.current?.focus({ preventScroll: true })
  }
  return { modules, update, trigger, hideModule }
}

export function ModuleMenu({ modules, trigger, update, mode, pure, selection, close, setPure }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const menu = useRef(null)
  const items = {
    fleet: ['车辆调度', 'Truck', 'aqua'],
    water: ['废水转移', 'Droplets', 'cyan'],
    risk: ['风险工单', 'ShieldAlert', 'red'],
    forecast:
      mode === 'device'
        ? ['设备监测', 'Activity', 'aqua']
        : mode === 'forecast'
          ? ['点位负荷', 'Gauge', 'aqua']
          : ['收运分析', 'ChartSpline', 'cyan'],
  }
  const count = allKeys.filter((key) => modules[key]).length
  function dismiss() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    function outside(e) {
      if (!menu.current?.contains(e.target) && !trigger.current?.contains(e.target)) setOpen(false)
    }
    function escape(e) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        dismiss()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open, trigger])

  function change(keys, visible) {
    if (pure) setPure(false)
    if (selection && keys.some((key) => key === 'risk' || key === 'forecast')) close()
    update(keys, visible)
  }
  return (
    <>
      <button
        className="ds-module-trigger"
        ref={trigger}
        aria-label="模块设置"
        title="显示或隐藏侧栏模块"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <i className="ds-module-glyph" aria-hidden="true">
          {['fleet', 'risk', 'water', 'forecast'].map((key) => (
            <i key={key} data-on={modules[key]} />
          ))}
        </i>
        <span>模块</span>
      </button>
      {open && (
        <section className="ds-module-menu" ref={menu} id={id} aria-label="侧栏模块">
          <div className="ds-module-heading">
            <h2>侧栏模块</h2>
            <small aria-live="polite">
              {count} / {allKeys.length} 已开启
            </small>
            <button onClick={dismiss} aria-label="关闭模块设置">
              <Icon name="X" size={16} />
            </button>
          </div>
          {pure && <p>调整模块将退出纯图模式</p>}
          {selection && <p>调整右栏将关闭当前详情</p>}
          {groups.map(({ label, keys }) => {
            const any = keys.some((key) => modules[key])
            return (
              <div key={label} className="ds-module-group" role="group" aria-label={label}>
                <div className="ds-module-side">
                  <strong>{label}</strong>
                  <button onClick={() => change(keys, !any)}>
                    {any ? '收起' : '展开'}
                    {label}
                  </button>
                </div>
                {keys.map((key) => {
                  const [title, icon, tone] = items[key]
                  return (
                    <button
                      key={key}
                      type="button"
                      role="switch"
                      className={'ds-module-row ' + tone}
                      aria-checked={modules[key]}
                      onClick={() => change([key], !modules[key])}
                    >
                      <Icon name={icon} size={17} />
                      {title}
                      <i aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            )
          })}
          <div className="ds-module-actions">
            <button
              onClick={() => change(allKeys, true)}
              disabled={count === allKeys.length && !pure && !selection}
            >
              全部显示
            </button>
            <button onClick={() => change(allKeys, false)} disabled={!count && !pure && !selection}>
              全部隐藏
            </button>
          </div>
        </section>
      )}
    </>
  )
}
