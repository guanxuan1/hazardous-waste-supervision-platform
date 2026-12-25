import { create } from 'zustand'
import { ApiError } from '../../../api/http/api-error'
import {
  fetchSnapshot,
  submitCommand,
  type Snapshot,
  type Account,
  type Command,
} from '../api/supervision.api'

export type Action = Pick<Command, 'action' | 'key' | 'id' | 'fields'>
export interface Scope {
  zone: string
  date: string
  span: number
}
interface Workspace {
  state: Snapshot | null
  current: Account | null
  updated: string
  syncCount: number
  loading: boolean
  pending: boolean
  error: string
  scope: Scope
  filter: (values: Partial<Scope>) => void
  load: () => Promise<void>
  sync: (onIdentityChange?: () => void) => Promise<void>
  submit: (input: Action, expected: number) => Promise<Snapshot>
}
export const workspaceRefreshMs = 10_000
const clock = () => new Date().toTimeString().slice(0, 8)
const syncError = '自动同步失败，将在下次同步时重试'
let reading: AbortController | undefined
export function stopReading() {
  reading?.abort()
  reading = undefined
}
export const useWorkspace = create<Workspace>((set, get) => ({
  state: null,
  current: null,
  updated: '',
  syncCount: 0,
  loading: false,
  pending: false,
  error: '',
  scope: { zone: '', date: '', span: 7 },
  filter(values) {
    set(({ scope }) => ({ scope: { ...scope, ...values } }))
  },
  load: () => get().sync(),
  async sync(onIdentityChange?: () => void) {
    // An explicit reload or a write always takes precedence over a background read.
    const before = get()
    if (before.pending || (onIdentityChange && (!before.current || reading))) return
    stopReading()
    const query = new AbortController()
    reading = query
    if (!onIdentityChange) set({ loading: true, error: '' })
    try {
      const state = await fetchSnapshot(query.signal)
      if (query.signal.aborted) return
      const current = state.current
      if (onIdentityChange) {
        const actor = before.current
        if (!actor || current.id !== actor.id || current.role !== actor.role ||
            current.companyId !== actor.companyId || current.zone !== actor.zone) {
          onIdentityChange()
          return
        }
        // Keep mounted filters, editors and their original command versions on unchanged reads.
        const same = state.version === before.state?.version && state.today === before.state.today
        set({
          ...(same ? {} : { state, current }),
          updated: clock(),
          syncCount: before.syncCount + 1,
          error: before.error === syncError ? '' : before.error,
        })
        return
      }
      set(({ scope, current: last }) => ({
        state,
        current,
        scope: last?.id === current.id && last.role === current.role && last.zone === current.zone
          ? { ...scope, date: scope.date || state.today }
          : { zone: '', date: state.today, span: 7 },
        updated: clock(),
      }))
    } catch (err) {
      if (query.signal.aborted) return
      if (err instanceof ApiError && err.status === 401) set({ state: null, current: null })
      else if (onIdentityChange) set({ error: get().error || syncError })
      else set({ error: err instanceof Error ? err.message : '工作台加载失败' })
    } finally {
      if (reading === query) {
        reading = undefined
        if (!onIdentityChange) set({ loading: false })
      }
    }
  },
  async submit(input, expected) {
    const { current, pending, state: before } = get()
    if (!current || !before || pending) throw Error('请等待上一次操作完成')
    if (!current.account) throw Error('请先登录')
    if (before.version !== expected) throw Error('页面数据已变化，请重新打开记录')
    stopReading()
    set({ loading: false, pending: true })
    try {
      const state = await submitCommand({
        ...input,
        account: current.account,
        role: current.role,
        version: expected,
      })
      set({ state, current: state.current, updated: clock(), error: '' })
      return state
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        set({ state: null, current: null })
      }
      if (err instanceof ApiError && err.status === 409) set({ error: '记录已更新，请刷新后重新办理' })
      throw err
    } finally {
      set({ pending: false })
    }
  },
}))
