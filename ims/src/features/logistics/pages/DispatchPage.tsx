import { useLayoutEffect } from 'react'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { ModelView } from '../components/ModelView'
import { useDispatchSession } from '../components/DispatchSession'
import { renderDispatch } from '../components/DispatchDesk.js'
import { setupMap } from '../components/routePlayback.js'

export default function DispatchPage({ context }: View) {
  const controls = useDispatchSession()
  useLayoutEffect(() => {
    const map = controls.switchRef.current?.closest('.fleet-desk')?.querySelector('.lg-map')
    if (map) return setupMap(map)
  }, [context, controls])
  if (controls.view === 'plan' && controls.selected.size) {
    return (
      <ModelView
        context={context}
        ids={[...controls.selected].sort().join(',')}
        render={(c, output) => renderDispatch(c, controls, output)}
      />
    )
  }
  return <OperationPage context={context} render={(c) => renderDispatch(c, controls, null)} />
}
