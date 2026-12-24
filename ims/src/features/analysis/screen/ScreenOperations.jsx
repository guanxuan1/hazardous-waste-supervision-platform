import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { clean, form } from '../../../components/operations/ui'
import { identify } from '../../../router/navigation'
import { operations } from '../../supervision/operations'
import { useWorkspace } from '../../supervision/stores/workspace'

// A legacy operation constructs its controls synchronously. Keep the same DOM and
// the original command revision while the map and the surrounding data refresh.
export function useScreenOperations(snapshot, current, stopTour, onSaved) {
  const [view, setView] = useState(null)
  const [notice, setNotice] = useState('')
  const [root] = useState(() => document.createElement('div'))
  const pending = useWorkspace((state) => state.pending)
  const source = useRef(null)
  const generation = useRef(0)
  const close = useCallback(() => {
    generation.current++
    root.replaceChildren()
    setView(null)
    if (source.current?.isConnected) source.current.focus({ preventScroll: true })
    source.current = null
  }, [root])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])
  const c = operations(snapshot, current, identify('/dispatch'), () => {})
  const host = {
    root,
    close,
    modal(title, html) {
      generation.current++
      stopTour()
      source.current ??= document.activeElement
      root.innerHTML = html
      clean(root)
      root.scrollTop = 0
      setView({ title, version: snapshot.version, editing: !!root.querySelector('form') })
    },
  }
  const submit = c.act
  Object.assign(c, {
    inline: true,
    viewRevision: () => generation.current,
    feature: 'logistics',
    modal: host.modal,
    close,
    toast: setNotice,
    form: (title, fields, save, label) => form(title, fields, save, label, host),
    async act(...args) {
      const session = useWorkspace.getState().current
      if (session?.id !== current.id || session?.role !== current.role)
        throw Error('账号已变更，请重新打开记录')
      const revision = generation.current
      const saved = await submit(...args)
      if (generation.current === revision) {
        close()
        onSaved(...args)
      }
      return saved
    },
  })
  const guard = (event) => {
    if ((!view && !pending) || event.target.closest('.ds-inline')) return
    const target = event.target.closest('button,a,input,select,.ds-point,[role=button],tr,summary')
    if (!target || target.closest('.ds-zoom,.ds-sync,.ds-full')) return
    if (!view?.editing && !pending) {
      close()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    setNotice(pending ? '正在提交，请稍候' : '请先提交或取消右侧表单')
  }
  return { c, view, close, guard, notice, root, pending }
}

export function InlineOperation({ actions }) {
  const { root, view, close, pending, c } = actions
  const container = useRef(null)
  const stale = c.version !== view.version
  useLayoutEffect(() => {
    const node = container.current
    node.replaceChildren(root)
    root.className = 'ds-editor'
    node.scrollTop = 0
    const target = root.querySelector(
      'input:enabled:not([hidden]),textarea:enabled,select:enabled,button:enabled',
    )
    target?.focus({ preventScroll: true })
    if (window.matchMedia('(max-width:875px),(max-height:590px)').matches)
      node.closest('section').scrollIntoView({ block: 'nearest' })
    return () => root.remove()
  }, [root, view])
  useLayoutEffect(() => {
    const submit = root.querySelector('[type=submit]')
    if (stale && submit) submit.disabled = true
    const cancel = root.querySelector('form>.end button[type=button]')
    if (cancel) cancel.disabled = pending
  }, [pending, root, stale, view])
  return (
    <section className="ds-panel ds-inline" aria-label={view.title}>
      <div className="ds-panel-head">
        <Icon name={view.editing ? 'ClipboardList' : 'FileCheck2'} size={16} />
        <h2>{view.title}</h2>
        <button aria-label="关闭办理面板" disabled={pending} onClick={close}>
          <Icon name="X" size={18} />
        </button>
      </div>
      {stale && (
        <p className="ds-warning" role="alert">
          数据已更新，保留原内容供核对。请关闭后重新办理。
        </p>
      )}
      <div ref={container} className="ds-scroll" aria-busy={pending} />
    </section>
  )
}
