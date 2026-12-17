import { useLayoutEffect, useRef } from 'react'
import { clean, resetTables } from '../../components/operations/ui.js'
import { renderLogistics } from '../logistics/logistics.js'
import { renderBusiness } from './business.js'
import type { Operations } from './operations'

/** Existing form and map controllers own only this region. React owns routing and the shell. */
export function BusinessPage({ context }: { context: Operations }) {
  const host = useRef<HTMLDivElement>(null)
  const route = useRef('')
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    const { page, pageId, section } = context
    const key = page + '/' + pageId
    resetTables(route.current !== key)
    route.current = key
    const render = section === 2 || section === 3 ? renderLogistics : renderBusiness
    node.innerHTML = render(page, context)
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
  }, [context])
  return <div ref={host} />
}
