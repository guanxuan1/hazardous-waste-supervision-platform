import { useEffect } from 'react'
import { create } from 'zustand'
import { registrationRequest, type Registration } from '../../../../frontend/src/components/account/registrationApi'
import { useWorkspace } from '../supervision/stores/workspace'

// The workbench and the review panel can be mounted together. Share one read per window.
const empty = { owner: '', rows: [] as Registration[], loading: false, error: '' }
const useQueue = create(() => empty)
let reading: AbortController | undefined
let readers = 0
let unsubscribe: (() => void) | undefined

async function readQueue(background = false) {
  const owner = useWorkspace.getState().current?.id
  if (!owner || (background && reading)) return
  reading?.abort()
  const ctrl = new AbortController()
  reading = ctrl
  if (!background) useQueue.setState({ loading: true, error: '' })
  try {
    const rows = await registrationRequest<Registration[]>('registrations', undefined, ctrl.signal)
    if (ctrl.signal.aborted || owner !== useWorkspace.getState().current?.id) return
    const last = useQueue.getState()
    if (background && !last.error && last.owner === owner && last.rows.length === rows.length &&
      last.rows.every((row, i) => row.id === rows[i].id && row.revision === rows[i].revision)) return
    useQueue.setState({ owner, rows, loading: false, error: '' })
  } catch (e) {
    if (ctrl.signal.aborted || background) return
    useQueue.setState({ loading: false, error: e instanceof Error ? e.message : '入驻申请加载失败，请刷新后重试。' })
  } finally {
    if (reading === ctrl) reading = undefined
  }
}

function watchQueue() {
  if (++readers === 1) {
    void readQueue()
    unsubscribe = useWorkspace.subscribe((next, last) => {
      if (!next.current || next.current.id !== last.current?.id) return
      // Submitting a new registration does not change the global business version.
      if (next.syncCount !== last.syncCount) void readQueue(true)
      else if (next.state !== last.state) void readQueue()
    })
  }
  return () => {
    if (--readers) return
    unsubscribe?.()
    reading?.abort()
    reading = undefined
    useQueue.setState(empty)
  }
}

export function useRegistrationQueue() {
  const actor = useWorkspace(s => s.current)
  const allowed = actor?.role === '审批员' || actor?.role === '演示管理员'
  const queue = useQueue()
  useEffect(() => allowed ? watchQueue() : undefined, [allowed, actor?.id])
  return {
    ...queue, allowed, rows: allowed && actor.id === queue.owner && !queue.error ? queue.rows : [],
    reload: () => void readQueue(),
  }
}
