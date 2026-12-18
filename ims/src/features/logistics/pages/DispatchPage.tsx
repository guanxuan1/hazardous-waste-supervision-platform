import { OperationPage } from '../../../components/operations/OperationPage'
import type { View } from '../../supervision/operations'
import { useDispatchSession } from '../components/DispatchSession'
import { renderDispatch } from '../components/DispatchDesk.js'

export default function DispatchPage({ context }: View) {
  const controls = useDispatchSession()
  return <OperationPage context={context} render={(c) => renderDispatch(c, controls)} />
}
