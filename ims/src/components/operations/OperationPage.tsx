import { useLayoutEffect, useRef } from 'react'
import { clean, resetTables } from './ui.js'
import type { Operations } from '../../features/supervision/operations'

export type Renderer = (context: Operations) => string

/** DOM forms and map controls are scoped to this region. React owns the shell. */
export function OperationPage({ context, render }: { context: Operations; render: Renderer }) {
  const host = useRef<HTMLDivElement>(null)
  const route = useRef('')
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    const { page, pageId } = context
    const key = page + '/' + pageId
    resetTables(route.current !== key)
    route.current = key
    node.innerHTML = render(context)
    for (const table of node.querySelectorAll('table')) {
      const headers = Array.from(table.querySelectorAll('thead th'), (el) => el.textContent)
      for (const tr of table.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
        Array.from(tr.cells).forEach((cell, i) => {
          cell.dataset.label = headers[i] || ''
        })
      }
    }
    clean()
    return () => {
      node.replaceChildren()
      clean()
    }
  }, [context, render])
  return <div ref={host} />
}
