import { useEffect, useState } from 'react'
import { registrationRequest, type Registration } from '../../../../frontend/src/components/account/registrationApi'
import { useWorkspace } from '../supervision/stores/workspace'

// Registration has its own queue. Do not infer its count from the wastewater ledger.
export function useRegistrationQueue() {
  const snapshot = useWorkspace(s => s.state)
  const actor = snapshot?.current
  const allowed = actor?.role === '审批员' || actor?.role === '演示管理员'
  const [rows, setRows] = useState<Registration[]>([])
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!allowed) return
    const ctrl = new AbortController()
    setLoading(true)
    setError('')
    registrationRequest<Registration[]>('registrations', undefined, ctrl.signal)
      .then(data => { if (!ctrl.signal.aborted) setRows(data) })
      .catch(e => {
        if (ctrl.signal.aborted) return
        setError(e instanceof Error ? e.message : '入驻申请加载失败，请刷新后重试。')
      })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    return () => ctrl.abort()
  }, [allowed, snapshot, revision])

  return {
    allowed, loading, error, rows: allowed && !error ? rows : [],
    reload: () => setRevision(n => n + 1),
  }
}
