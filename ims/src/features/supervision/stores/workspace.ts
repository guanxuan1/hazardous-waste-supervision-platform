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
  select: (user: Account) => void
  submit: (input: Action, expected: number) => Promise<Snapshot>
}
const clock = () => new Date().toTimeString().slice(0, 8)
const resolveUser = (s: Snapshot, account: string) => {
  const enabled = s.data.users.filter((user) => user.status === '启用')
  const found =
    enabled.find((user) => user.account === account) ?? enabled.find((user) => user.account === 'demo00')
  if (!found) throw Error('未找到可用的演示账号')
  return found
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
      const current = resolveUser(state, localStorage.getItem('wasteAccount') || 'demo00')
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
  select(user) {
    if (get().pending) return
    localStorage.setItem('wasteAccount', user.account)
    set({ current: user })
  },
  async submit(input, expected) {
    const { current, pending, state: before } = get()
    if (!current || !before || pending) throw Error('请等待上一次操作完成')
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
      set({ state, current: resolveUser(state, current.account), updated: clock(), error: '' })
      return state
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) set({ error: '记录已更新，请刷新后重新办理' })
      throw err
    } finally {
      set({ pending: false })
    }
  },
}))
