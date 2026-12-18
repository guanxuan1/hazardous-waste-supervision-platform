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
  loading: boolean
  pending: boolean
  error: string
  scope: Scope
  filter: (values: Partial<Scope>) => void
  load: () => Promise<void>
  submit: (input: Action, expected: number) => Promise<Snapshot>
}
const clock = () => new Date().toTimeString().slice(0, 8)
// Only a server-authenticated snapshot can grant business permissions.
const visitor: Account = {
  account: '',
  id: '',
  role: '访客',
  name: '访客浏览',
  zone: '',
  company: '',
  companyId: '',
  phone: '',
  type: 'visitor',
  initial: false,
}
let reading: AbortController | undefined
export function stopReading() {
  reading?.abort()
  reading = undefined
}
export const useWorkspace = create<Workspace>((set, get) => ({
  state: null,
  current: null,
  updated: '',
  loading: false,
  pending: false,
  error: '',
  scope: { zone: '', date: '', span: 7 },
  filter(values) {
    set(({ scope }) => ({ scope: { ...scope, ...values } }))
  },
  async load() {
    if (get().pending) return
    stopReading()
    const query = new AbortController()
    reading = query
    set({ loading: true, error: '' })
    try {
      const state = await fetchSnapshot(query.signal)
      if (query.signal.aborted) return
      const current = state.current ?? visitor
      set(({ scope }) => ({
        state,
        current,
        scope: { ...scope, date: scope.date || state.today },
        updated: clock(),
      }))
    } catch (err) {
      if (!query.signal.aborted) set({ error: err instanceof Error ? err.message : '工作台加载失败' })
    } finally {
      if (reading === query) {
        reading = undefined
        set({ loading: false })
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
      set({ state, current: state.current ?? visitor, updated: clock(), error: '' })
      return state
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        set({ pending: false, state: null, current: null })
        await get().load()
      }
      if (err instanceof ApiError && err.status === 409) set({ error: '记录已更新，请刷新后重新办理' })
      throw err
    } finally {
      set({ pending: false })
    }
  },
}))
