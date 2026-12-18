import { useLayoutEffect, useMemo, useRef } from 'react'
import { renderWithMetrics } from './metrics.js'
import { clean, renderWithTables } from './ui.js'
import type { Operations } from '../../features/supervision/operations'

export type Renderer = (context: Operations) => string

/** DOM forms and map controls are scoped to this region. React owns the shell. */
export function OperationPage({ context, render }: { context: Operations; render: Renderer }) {
  const host = useRef<HTMLDivElement>(null)
  const views = useMemo(() => new Map(), [context.viewKey])
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    node.innerHTML = renderWithTables(views, () => renderWithMetrics(context, render))
    // Generated grids already include mobile labels. Fill in only handwritten tables.
    for (const cell of node.querySelectorAll<HTMLTableCellElement>('tbody td:not([data-label])')) {
      const header = cell.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]
      cell.dataset.label = header?.textContent || ''
    }
    clean(node)
    return () => node.replaceChildren()
  }, [context, render, views])
  return <div ref={host} />
}
