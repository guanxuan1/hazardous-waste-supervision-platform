import { useLayoutEffect, useRef } from 'react'
import { mapPanel } from '../collection-map.js'
import { clean } from '../../../components/operations/ui.js'
import { useWorkspace } from '../../supervision/stores/workspace'
import type { View } from '../../supervision/operations'
export function CollectionMap({ context }: View) {
  const host = useRef<HTMLDivElement>(null)
  const scope = useWorkspace((s) => s.scope)
  useLayoutEffect(() => {
    const node = host.current
    if (!node) return
    node.innerHTML = mapPanel(context, scope)
    clean(node)
    return () => node.replaceChildren()
  }, [context, scope])
  return <div className="contents" ref={host} />
}
