import { useState, useLayoutEffect } from 'react'
import { identityChanged } from '../../../../frontend/src/components/account/api'
import { close } from '../../components/operations/ui.js'
import { type RouteInfo } from '../../router/navigation'
import type { Panel } from '../ShellDialogs'

export function useWorkspacePanel(route: RouteInfo) {
  const [panel, open] = useState<Panel | null>(null)
  useLayoutEffect(() => {
    const dismiss = () => {
      close()
      open(null)
    }
    dismiss()
    const onKey = (e: KeyboardEvent) => {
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
  return { panel, open }
}
