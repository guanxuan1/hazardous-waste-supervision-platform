import { useState, useLayoutEffect } from 'react'
import { identityChanged } from '../../../../frontend/src/components/account/api'
import { close } from '../../components/operations/ui.js'
import { type RouteInfo } from '../../router/navigation'
import type { Panel } from '../ShellDialogs'

export function useWorkspacePanel(route: RouteInfo) {
  const [drawer, setDrawer] = useState<number | null>(null)
  const [panel, open] = useState<Panel | null>(null)
  useLayoutEffect(() => {
    if (drawer === null) return
    const screen = matchMedia('(max-width: 960px)')
    const dismiss = () => setDrawer(null)
    document.body.classList.add('drawerOpen')
    screen.addEventListener('change', dismiss)
    const target =
      document.querySelector<HTMLElement>('#rail [aria-current]') ??
      document.querySelector<HTMLElement>('#rail .ib')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
    return () => {
      document.body.classList.remove('drawerOpen')
      screen.removeEventListener('change', dismiss)
      document.getElementById('module-' + drawer)?.focus({ preventScroll: true })
    }
  }, [drawer])
  useLayoutEffect(() => {
    const dismiss = () => {
      close()
      open(null)
      setDrawer(null)
    }
    dismiss()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setDrawer(null)
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        !(e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]'))
      ) {
        e.preventDefault()
        open('search')
      }
    }
    const onLink = (e: MouseEvent) => {
      const link = e.target instanceof Element && e.target.closest('a[href^="#"]')
      if (link && !(e.defaultPrevented && link.closest('.moduleNav'))) dismiss()
    }
    const identity = (e: StorageEvent) => {
      if (e.key === identityChanged) dismiss()
    }
    window.addEventListener('storage', identity)
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onLink)
    return () => {
      window.removeEventListener('storage', identity)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onLink)
    }
  }, [route])
  return { panel, open, drawer, setDrawer }
}
