import { useLayoutEffect } from 'react'
import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { useDispatchSession } from '../components/DispatchSession'
import { renderDispatch } from '../components/DispatchDesk.js'
import { setupMap } from '../components/routePlayback.js'

export default function DispatchPage({ context }: View) {
  const controls = useDispatchSession()
  useLayoutEffect(() => {
    const map = controls.switchRef.current?.closest('.fleet-desk')?.querySelector('.lg-map')
    if (map) return setupMap(map)
  }, [context, controls])
  return <OperationPage context={context} render={(c) => renderDispatch(c, controls)} />
}
