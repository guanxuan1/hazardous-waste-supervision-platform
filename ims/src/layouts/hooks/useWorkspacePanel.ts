import { useState, useLayoutEffect } from 'react'
import { close } from '../../components/operations/ui.js'
import { titles, type RouteInfo } from '../../router/navigation'
import type { Panel } from '../ShellDialogs'

export function useWorkspacePanel(route: RouteInfo) {
  const { page } = route
  const [panel, open] = useState<Panel | null>(null)
  useLayoutEffect(() => {
    document.title = titles[page] + ' · 危废监管平台'
    const dismiss = () => {
      close()
      open(null)
      document.body.classList.remove('drawerOpen')
    }
    dismiss()
    if (route.feature !== 'logistics') window.scrollTo(0, 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') document.body.classList.remove('drawerOpen')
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
      if (e.target instanceof Element && e.target.closest('a[href^="#"]')) dismiss()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onLink)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onLink)
    }
  }, [route])
  return { panel, open }
}
